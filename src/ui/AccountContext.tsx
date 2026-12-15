import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Outlet } from 'react-router-dom'
import type { LocalOwner } from '../storage/db'
import { createAccount, type LogoutResult, type MigrateChoice } from '../sync/account'
import type { AccountServices, AuthInitResult, AuthUser } from '../sync/auth'
import { startSyncLoop } from '../sync/loop'
import { createSync } from '../sync/sync'
import { useApp } from './AppContext'
import Login from './screens/Login'
import MigrateQuestion from './screens/MigrateQuestion'
import OtherOwner from './screens/OtherOwner'
import StorageWarning from './screens/StorageWarning'

export type AccountPhase =
  | { name: 'starting' }
  /** IndexedDB が使えない（メモリだけ）。ログイン・同期の前に知らせる */
  | { name: 'storage-warning'; init: AuthInitResult }
  | { name: 'signed-out'; error?: 'login-failed' }
  /** 「この きろくを このアカウントに うつす？」（ログイン前の記録があるとき） */
  | { name: 'ask'; user: AuthUser }
  /** 端末に、別の人のまだ送れていない記録がある */
  | { name: 'other-owner'; user: AuthUser; previous: LocalOwner | null; pending: number }
  | { name: 'pulling'; user: AuthUser }
  | { name: 'pull-failed'; user: AuthUser; choice: MigrateChoice | 'discard-other' }
  | { name: 'ready'; user: AuthUser; pullFirst: boolean }

export interface AccountValue {
  phase: AccountPhase
  online: () => boolean
  /** ゲームの上に出す短いお知らせ（前の人の記録を消した など） */
  notice: string | null
  dismissNotice(): void
  signIn(): Promise<void>
  answer(choice: MigrateChoice): void
  /** 前の人のまだ送れていない記録を捨てて、いまの人で始める */
  discardOther(): void
  /** 端末は消さずにログアウトだけ（前の人でログインしなおすため） */
  signOutOnly(): Promise<void>
  retry(): void
  ackStorageWarning(): void
  /** 'done' ならログイン画面へ */
  logout(opts?: { discardDeadLetters?: boolean }): Promise<LogoutResult>
  /** サーバーで消せなければ投げる */
  deleteAccount(): Promise<void>
  /** いまサーバーに送れない（受けつけられなかった）行の数 */
  deadLetterCount(): Promise<number>
}

export const OTHER_WIPED_NOTICE = 'まえの ひとの きろくは サーバーに あるので、この たんまつから けしたよ'

const AccountContext = createContext<AccountValue | null>(null)

/** ログイン必須で動いているときだけ値がある（テストで services を渡さなければ null） */
export function useAccount(): AccountValue | null {
  return useContext(AccountContext)
}

const defaultOnline = () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false)

const userOf = (p: AccountPhase): AuthUser | null => ('user' in p ? p.user : null)

/**
 * ログインの状態を持つ。起動時に auth.init()（OAuth の戻り ?code= を受けてアドレスをきれいにする）が
 * 終わるまでは children（HashRouter）を描かない。
 */
export function AccountProvider({ services, children }: { services: AccountServices; children: ReactNode }) {
  const { store, sound } = useApp()
  const { auth, remote } = services
  const online = services.online ?? defaultOnline
  const [phase, setPhaseState] = useState<AccountPhase>({ name: 'starting' })
  const [notice, setNotice] = useState<string | null>(null)
  // 同期が「いまログインしている人」を読むため（端末の記録の持ち主とちがえば送らない）
  const phaseRef = useRef<AccountPhase>(phase)
  const setPhase = useCallback((p: AccountPhase) => {
    phaseRef.current = p
    setPhaseState(p)
  }, [])
  const paused = useRef(false)
  const started = useRef(false)

  const sync = useMemo(
    () => createSync({ store, remote, online, sessionUserId: () => userOf(phaseRef.current)?.id ?? null }),
    [store, remote, online],
  )
  const account = useMemo(() => createAccount({ store, auth, sync }), [store, auth, sync])

  const finishAdopt = useCallback(
    async (user: AuthUser, choice: MigrateChoice | 'discard-other', run: () => Promise<boolean>) => {
      setPhase({ name: 'pulling', user })
      const ok = await run().catch((e) => {
        console.warn('first login failed', e)
        return false
      })
      if (ok) store.getSound().then((s) => sound.apply(s), () => {})
      setPhase(ok ? { name: 'ready', user, pullFirst: false } : { name: 'pull-failed', user, choice })
    },
    [store, sound, setPhase],
  )

  const adopt = useCallback(
    (user: AuthUser, choice: MigrateChoice) => finishAdopt(user, choice, () => account.adopt(user, choice)),
    [account, finishAdopt],
  )
  const discardOtherAndAdopt = useCallback(
    (user: AuthUser) => finishAdopt(user, 'discard-other', () => account.discardOtherAndAdopt(user)),
    [account, finishAdopt],
  )

  const begin = useCallback(
    async (init: AuthInitResult) => {
      const user = init.user
      if (!user) return setPhase({ name: 'signed-out', error: init.error })
      setPhase({ name: 'pulling', user })
      const d = await account.decide(user)
      switch (d.kind) {
        case 'owner':
          return setPhase({ name: 'ready', user, pullFirst: true })
        case 'ask':
          return setPhase({ name: 'ask', user })
        case 'other-owner':
          return setPhase({ name: 'other-owner', user, previous: d.previous, pending: d.pending })
        case 'other-wiped':
          setNotice(OTHER_WIPED_NOTICE)
          return adopt(user, 'move')
        case 'fresh':
          return adopt(user, 'move')
      }
    },
    [account, adopt, setPhase],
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
        setPhase({ name: 'signed-out' })
      })
  }, [auth, store, begin, setPhase])

  useEffect(() => auth.onSignedOut(() => setPhase({ name: 'signed-out' })), [auth, setPhase])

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
      discardOther() {
        if (phase.name === 'other-owner') void discardOtherAndAdopt(phase.user)
      },
      async signOutOnly() {
        await account.signOutOnly()
        setPhase({ name: 'signed-out' })
      },
      retry() {
        if (phase.name !== 'pull-failed') return
        if (phase.choice === 'discard-other') void discardOtherAndAdopt(phase.user)
        else void adopt(phase.user, phase.choice)
      },
      ackStorageWarning() {
        if (phase.name === 'storage-warning') void begin(phase.init)
      },
      async logout(opts) {
        const r = await account.logout(opts)
        if (r === 'done') {
          setNotice(null)
          setPhase({ name: 'signed-out' })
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
        setPhase({ name: 'signed-out' })
      },
      deadLetterCount: () => store.deadLetterCount(),
    }),
    [phase, online, notice, auth, adopt, discardOtherAndAdopt, begin, account, store, setPhase],
  )

  if (phase.name === 'starting') return <p className="screen">よみこみちゅう…</p>
  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>
}

/** ログインしてサーバーと合わせ終わるまで、ゲームの画面を出さない */
export function RequireAccount() {
  const a = useAccount()
  if (!a) return <Outlet />
  const { phase } = a
  switch (phase.name) {
    case 'starting':
      return <p className="screen">よみこみちゅう…</p>
    case 'storage-warning':
      return <StorageWarning onContinue={a.ackStorageWarning} />
    case 'signed-out':
      return <Login error={phase.error} />
    case 'ask':
      return <MigrateQuestion user={phase.user} onAnswer={a.answer} />
    case 'other-owner':
      return <OtherOwner previous={phase.previous} pending={phase.pending} onRelogin={a.signOutOnly} onDiscard={a.discardOther} />
    case 'pulling':
      return <p className="screen">サーバーの きろくと あわせて いるよ…</p>
    case 'pull-failed':
      return (
        <main className="screen">
          <p role="alert">サーバーと つながらなかったよ。ネットに つながって いるか たしかめてね</p>
          <button type="button" className="btn primary" onClick={a.retry}>
            もういちど
          </button>
        </main>
      )
    case 'ready':
      return (
        <>
          {a.notice && (
            <div className="screen account-notice" role="status">
              <p className="notice">{a.notice}</p>
              <button type="button" className="btn" onClick={a.dismissNotice}>
                とじる
              </button>
            </div>
          )}
          <Outlet />
        </>
      )
  }
}
