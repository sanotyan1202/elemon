import { createContext, Fragment, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Outlet } from 'react-router-dom'
import { isGuestOwner, type GuestClaim, type LocalOwner } from '../storage/db'
import { createAccount, type LogoutResult, type MigrateChoice } from '../sync/account'
import type { AccountServices, AuthInitResult, AuthUser } from '../sync/auth'
import { startSyncLoop } from '../sync/loop'
import { createSync, type RemoteSummary } from '../sync/sync'
import { useApp } from './AppContext'
import MigrateQuestion from './screens/MigrateQuestion'
import OtherOwner from './screens/OtherOwner'
import SessionEnded from './screens/SessionEnded'
import StorageWarning from './screens/StorageWarning'

export type AccountPhase =
  | { name: 'starting' }
  /** IndexedDB が使えない（メモリだけ）。あそぶ前に知らせる */
  | { name: 'storage-warning'; init: AuthInitResult }
  /** ログインしないで あそんで いる（記録は この 端末だけ。サーバーには 送らない） */
  | { name: 'guest' }
  /** ログインが 切れた。端末には その人の 記録が ある（ゲストの 記録と まぜない・かってに けさない） */
  | { name: 'signed-out-owner'; previous: LocalOwner; pending: number }
  /** 保護者が ログインした。ゲストの 記録が あり、サーバーにも 記録が ある → どうするか えらぶ */
  | { name: 'ask'; user: AuthUser; remote: RemoteSummary }
  /**
   * 端末に、別の人のまだ送れていない記録がある。
   * user が null なら ログインして いない（ゲストで はじめようと したら、だれの ものか 分からない 残りが あった）
   */
  | { name: 'other-owner'; user: AuthUser | null; previous: LocalOwner | null; pending: number }
  | { name: 'pulling'; user: AuthUser }
  | { name: 'pull-failed'; user: AuthUser; choice: MigrateChoice | 'discard-other' | 'link' }
  | { name: 'ready'; user: AuthUser; pullFirst: boolean }
  /** 端末の 記録を 読めなかった */
  | { name: 'error' }

export interface AccountValue {
  phase: AccountPhase
  online: () => boolean
  /** ゲームの上に出す短いお知らせ（前の人の記録を消した など） */
  notice: string | null
  dismissNotice(): void
  /** Google のページへ（保護者の 画面から） */
  signIn(): Promise<void>
  answer(choice: MigrateChoice): void
  /** ログインを やめて ゲストに もどる（端末の 記録は そのまま） */
  cancelLogin(): Promise<void>
  /** 前の人のまだ送れていない記録を捨てて、いまの人（ログインして いなければ ゲスト）で始める */
  discardOther(): void
  /** 端末は消さずにログアウトだけ（前の人でログインしなおすため） */
  signOutOnly(): Promise<void>
  /** ログインが 切れた 人の 記録を 端末から 消して、ゲストで はじめる（確認の あとで 呼ぶ） */
  discardAndStartGuest(): Promise<void>
  retry(): void
  ackStorageWarning(): void
  /** 'done' なら端末を消して、ゲストとして はじめから */
  logout(opts?: { discardDeadLetters?: boolean }): Promise<LogoutResult>
  /** サーバーで消せなければ投げる */
  deleteAccount(): Promise<void>
  /** いまサーバーに送れない（受けつけられなかった）行の数 */
  deadLetterCount(): Promise<number>
}

export const OTHER_WIPED_NOTICE = 'まえの ひとの きろくは サーバーに あるので、この たんまつから けしたよ'
export const LOGIN_FAILED_NOTICE = 'ログイン できなかったよ。もういちど ためしてね'

const AccountContext = createContext<AccountValue | null>(null)

/** ログインの しくみが あるときだけ値がある（テストで services を渡さない・ログインなしの ビルドでは null） */
export function useAccount(): AccountValue | null {
  return useContext(AccountContext)
}

/** ログインしないで あそんで いる（ログインの しくみが ある ときだけ true） */
export function useIsGuest(): boolean {
  return useAccount()?.phase.name === 'guest'
}

const defaultOnline = () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false)

const userOf = (p: AccountPhase): AuthUser | null => ('user' in p ? p.user : null)

/** ゲームを 出す 状態の だれ（かわったら ゲームの 画面を 作りなおす） */
const playKey = (p: AccountPhase): string | null =>
  p.name === 'ready' ? `user:${p.user.id}` : p.name === 'guest' ? 'guest' : null

/**
 * ログインの状態を持つ。起動時に auth.init()（OAuth の戻り ?code= を受けてアドレスをきれいにする）が
 * 終わるまでは children（HashRouter）を描かない。ログインして いなければ ゲストとして あそぶ。
 */
export function AccountProvider({ services, children }: { services: AccountServices; children: ReactNode }) {
  const { store, sound } = useApp()
  const { auth, remote } = services
  const online = services.online ?? defaultOnline
  const [phase, setPhaseState] = useState<AccountPhase>({ name: 'starting' })
  const [notice, setNotice] = useState<string | null>(null)
  // 同期が「いまログインしている人」を読むため（端末の記録の持ち主とちがえば送らない）
  const phaseRef = useRef<AccountPhase>(phase)
  // ゲームの 画面の 作りなおし（ログアウトして ゲストに なった など）
  const [epoch, setEpoch] = useState(0)
  const setPhase = useCallback((p: AccountPhase) => {
    const before = playKey(phaseRef.current)
    phaseRef.current = p
    const after = playKey(p)
    if (after !== null && after !== before) setEpoch((e) => e + 1)
    setPhaseState(p)
  }, [])
  const paused = useRef(false)
  const started = useRef(false)

  const sync = useMemo(
    () => createSync({ store, remote, online, sessionUserId: () => userOf(phaseRef.current)?.id ?? null }),
    [store, remote, online],
  )
  const account = useMemo(() => createAccount({ store, auth, sync }), [store, auth, sync])

  // ほかの タブで 持ち主が かわったら（ログアウト・ほかの 人の ログイン）、この タブの 書きこみは とおさない
  useEffect(
    () =>
      store.setWriteGuard((owner) => {
        const p = phaseRef.current
        if (p.name === 'guest') return isGuestOwner(owner)
        if (p.name === 'ready') return owner?.id === p.user.id
        return false
      }),
    [store],
  )

  const reloadSound = useCallback(() => {
    store.getSound().then((s) => sound.apply(s), () => {})
  }, [store, sound])

  const applyClaim = useCallback(
    (claim: GuestClaim, error?: 'login-failed') => {
      switch (claim.kind) {
        case 'guest':
          if (error) setNotice(LOGIN_FAILED_NOTICE)
          reloadSound()
          return setPhase({ name: 'guest' })
        case 'owned':
          return setPhase({ name: 'signed-out-owner', previous: claim.owner, pending: claim.pending })
        case 'leftover':
          return setPhase({ name: 'other-owner', user: null, previous: null, pending: claim.pending })
      }
    },
    [reloadSound, setPhase],
  )

  const enterGuest = useCallback(
    async (error?: 'login-failed') => {
      try {
        applyClaim(await account.startGuest(), error)
      } catch (e) {
        console.warn('starting as a guest failed', e)
        setPhase({ name: 'error' })
      }
    },
    [account, applyClaim, setPhase],
  )

  const finishAdopt = useCallback(
    async (user: AuthUser, choice: MigrateChoice | 'discard-other', run: () => Promise<boolean>) => {
      setPhase({ name: 'pulling', user })
      const ok = await run().catch((e) => {
        console.warn('first login failed', e)
        return false
      })
      if (ok) reloadSound()
      setPhase(ok ? { name: 'ready', user, pullFirst: false } : { name: 'pull-failed', user, choice })
    },
    [reloadSound, setPhase],
  )

  const adopt = useCallback(
    (user: AuthUser, choice: MigrateChoice) => finishAdopt(user, choice, () => account.adopt(user, choice)),
    [account, finishAdopt],
  )
  const discardOtherAndAdopt = useCallback(
    (user: AuthUser) => finishAdopt(user, 'discard-other', () => account.discardOtherAndAdopt(user)),
    [account, finishAdopt],
  )

  /** ゲストの 記録を むすびつける: サーバーが 空なら そのまま 送る。記録が あれば 保護者に きく（まぜない） */
  const link = useCallback(
    async (user: AuthUser) => {
      setPhase({ name: 'pulling', user })
      const summary = await account.remoteSummary().catch(() => null)
      if (!summary) return setPhase({ name: 'pull-failed', user, choice: 'link' })
      if (summary.empty) return adopt(user, 'move')
      setPhase({ name: 'ask', user, remote: summary })
    },
    [account, adopt, setPhase],
  )

  const begin = useCallback(
    async (init: AuthInitResult) => {
      const user = init.user
      if (!user) return enterGuest(init.error)
      setPhase({ name: 'pulling', user })
      const d = await account.decide(user)
      switch (d.kind) {
        case 'owner':
          return setPhase({ name: 'ready', user, pullFirst: true })
        case 'link':
          return link(user)
        case 'other-owner':
          return setPhase({ name: 'other-owner', user, previous: d.previous, pending: d.pending })
        case 'other-wiped':
          setNotice(OTHER_WIPED_NOTICE)
          return adopt(user, 'move')
        case 'fresh':
          return adopt(user, 'move')
      }
    },
    [account, adopt, link, enterGuest, setPhase],
  )

  useEffect(() => {
    if (started.current) return
    started.current = true
    auth
      .init()
      .catch((e): AuthInitResult => {
        console.warn('auth init failed', e)
        return { user: null }
      })
      .then((init) => (store.available ? begin(init) : setPhase({ name: 'storage-warning', init })))
      .catch((e) => {
        console.warn('login start failed', e)
        return enterGuest()
      })
  }, [auth, store, begin, enterGuest, setPhase])

  useEffect(
    () =>
      auth.onSignedOut(() => {
        const p = phaseRef.current
        if (p.name === 'starting' || p.name === 'storage-warning') return
        void enterGuest()
      }),
    [auth, enterGuest],
  )

  // ほかのタブでログインした（ちがう人なら最初から決めなおす。同じ人のセッション更新は何もしない）
  useEffect(
    () =>
      auth.onSignedIn((user) => {
        const p = phaseRef.current
        if (p.name === 'starting' || p.name === 'storage-warning') return
        if (userOf(p)?.id === user.id) return
        begin({ user }).catch((e) => console.warn('login start failed', e))
      }),
    [auth, begin],
  )

  useEffect(() => {
    if (phase.name !== 'ready') return
    return startSyncLoop({ sync, pullFirst: phase.pullFirst, isPaused: () => paused.current })
  }, [phase, sync])

  const value = useMemo<AccountValue>(
    () => ({
      phase,
      online,
      notice,
      dismissNotice: () => setNotice(null),
      async signIn() {
        await auth.signInWithGoogle()
      },
      answer(choice) {
        if (phase.name === 'ask') void adopt(phase.user, choice)
      },
      async cancelLogin() {
        await account.signOutOnly()
        await enterGuest()
      },
      discardOther() {
        if (phase.name !== 'other-owner') return
        if (phase.user) void discardOtherAndAdopt(phase.user)
        else
          account.discardAndStartGuest().then(
            (c) => applyClaim(c),
            (e) => {
              console.warn('discard failed', e)
              setPhase({ name: 'error' })
            },
          )
      },
      async signOutOnly() {
        await account.signOutOnly()
        await enterGuest()
      },
      async discardAndStartGuest() {
        if (phase.name !== 'signed-out-owner') return
        applyClaim(await account.discardAndStartGuest())
      },
      retry() {
        if (phase.name !== 'pull-failed') return
        if (phase.choice === 'discard-other') void discardOtherAndAdopt(phase.user)
        else if (phase.choice === 'link') void link(phase.user)
        else void adopt(phase.user, phase.choice)
      },
      ackStorageWarning() {
        if (phase.name === 'storage-warning') void begin(phase.init)
      },
      async logout(opts) {
        const r = await account.logout(opts)
        if (r === 'done') {
          setNotice(null)
          await enterGuest()
        }
        return r
      },
      async deleteAccount() {
        paused.current = true
        try {
          await account.deleteAccount()
        } finally {
          paused.current = false
        }
        setNotice(null)
        await enterGuest()
      },
      deadLetterCount: () => store.deadLetterCount(),
    }),
    [phase, online, notice, auth, adopt, discardOtherAndAdopt, link, begin, enterGuest, applyClaim, account, store, setPhase],
  )

  if (phase.name === 'starting') return <p className="screen">よみこみちゅう…</p>
  return (
    <AccountContext.Provider value={value}>
      <PlayEpoch.Provider value={epoch}>{children}</PlayEpoch.Provider>
    </AccountContext.Provider>
  )
}

const PlayEpoch = createContext(0)

/** ログインの 状態が きまるまで（サーバーと 合わせ終わる・ゲストに なる まで）、ゲームの画面を出さない */
export function RequireAccount() {
  const a = useAccount()
  const epoch = useContext(PlayEpoch)
  if (!a) return <Outlet />
  const { phase } = a
  switch (phase.name) {
    case 'starting':
      return <p className="screen">よみこみちゅう…</p>
    case 'storage-warning':
      return <StorageWarning onContinue={a.ackStorageWarning} />
    case 'error':
      return <p className="screen" role="alert">よみこめなかったよ。もういちど ひらいてね</p>
    case 'signed-out-owner':
      return <SessionEnded previous={phase.previous} pending={phase.pending} />
    case 'ask':
      return <MigrateQuestion user={phase.user} remote={phase.remote} onAnswer={a.answer} onCancel={a.cancelLogin} />
    case 'other-owner':
      return (
        <OtherOwner
          previous={phase.previous}
          pending={phase.pending}
          onRelogin={phase.user && phase.previous ? a.signOutOnly : undefined}
          onDiscard={a.discardOther}
        />
      )
    case 'pulling':
      return <p className="screen">サーバーの きろくと あわせて いるよ…</p>
    case 'pull-failed':
      return (
        <main className="screen">
          <p role="alert">サーバーと つながらなかったよ。ネットに つながって いるか たしかめてね</p>
          <div className="menu">
            <button type="button" className="btn primary" onClick={a.retry}>
              もういちど
            </button>
            <button type="button" className="btn" onClick={() => void a.cancelLogin()}>
              ログインを やめる
            </button>
          </div>
        </main>
      )
    case 'guest':
    case 'ready':
      return (
        // ゲストに なった・ちがう 人に なった ときは ゲームの 画面を 作りなおす（前の 人の モンスターを 出さない）
        <Fragment key={epoch}>
          {a.notice && (
            <div className="screen account-notice" role="status">
              <p className="notice">{a.notice}</p>
              <button type="button" className="btn" onClick={a.dismissNotice}>
                とじる
              </button>
            </div>
          )}
          <Outlet />
        </Fragment>
      )
  }
}
