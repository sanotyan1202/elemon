import { Fragment, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Outlet } from 'react-router-dom'
import type { LocalOwner } from '../storage/db'
import { cleanPlayerName, createAccount, type LogoutResult, type MigrateChoice, type SwitchResult } from '../sync/account'
import type { AccountServices, AuthInitResult, AuthUser } from '../sync/auth'
import { startSyncLoop } from '../sync/loop'
import { createSync, type PlayerInfo } from '../sync/sync'
import { clearPendingConsent, getPendingConsent, setPendingConsentRaw } from './ageGate'
import { useApp } from './AppContext'
import LoginFlow from './screens/Login'
import MigrateQuestion from './screens/MigrateQuestion'
import OtherOwner from './screens/OtherOwner'
import PlayerSelect from './screens/PlayerSelect'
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
  /** 「だれが あそぶ？」（プレイヤーを えらぶ・つくる） */
  | { name: 'players'; user: AuthUser; players: PlayerInfo[]; choice: MigrateChoice }
  /** プレイヤーの 一覧を 読めなかった */
  | { name: 'players-failed'; user: AuthUser; choice: MigrateChoice }
  | { name: 'pulling'; user: AuthUser }
  | { name: 'pull-failed'; user: AuthUser; playerId: string; choice: MigrateChoice }
  | { name: 'ready'; user: AuthUser; playerId: string; pullFirst: boolean }

export interface AccountValue {
  phase: AccountPhase
  online: () => boolean
  /** ゲームの上に出す短いお知らせ（前の人の記録を消した など） */
  notice: string | null
  dismissNotice(): void
  /** Google のページへ */
  signIn(): Promise<void>
  /** メールに コードを 送る（失敗は AuthCodeError） */
  sendEmailCode(email: string): Promise<void>
  /** コードで ログイン（失敗は AuthCodeError）。うまくいけば ログインの つづきへ すすむ */
  verifyEmailCode(email: string, code: string): Promise<void>
  answer(choice: MigrateChoice): void
  /** 前の人のまだ送れていない記録を捨てて、いまの人で始める */
  discardOther(): void
  /** 端末は消さずにログアウトだけ（前の人でログインしなおすため） */
  signOutOnly(): Promise<void>
  retry(): void
  ackStorageWarning(): void
  /** 「だれが あそぶ？」で えらんだ */
  pickPlayer(playerId: string): void
  /** 「だれが あそぶ？」で つくって その子で はじめる（失敗は 投げる） */
  createAndPick(name: string): Promise<void>
  /** このアカウントの プレイヤー（読めなければ 投げる） */
  listPlayers(): Promise<PlayerInfo[]>
  /** プレイヤーを ふやす（切りかえは しない。失敗は 投げる） */
  addPlayer(name: string): Promise<PlayerInfo>
  /** いまの プレイヤーの なまえを かえる */
  renamePlayer(name: string): Promise<void>
  /** 切りかえる（送り終えてから 端末を 消して 読む）。'done' なら その子で あそべる */
  switchPlayer(playerId: string, opts?: { discardDeadLetters?: boolean }): Promise<SwitchResult>
  /** ほかの プレイヤーを 消す（サーバーの 記録ごと。失敗は 投げる） */
  deletePlayer(playerId: string): Promise<void>
  /** 'done' ならログイン画面へ */
  logout(opts?: { discardDeadLetters?: boolean }): Promise<LogoutResult>
  /** サーバーで消せなければ投げる */
  deleteAccount(): Promise<void>
  /** いまサーバーに送れない（受けつけられなかった）行の数 */
  deadLetterCount(): Promise<number>
  /** サーバーの 記録を 読んで 合わせた 回数（ふえたら 表示を 計算しなおす） */
  dataVersion: number
}

export const OTHER_WIPED_NOTICE = 'まえの ひとの きろくは サーバーに あるので、この たんまつから けしたよ'
export const PLAYER_DELETED_NOTICE = 'この プレイヤーは ほかの たんまつで けされたよ。あそぶ ひとを えらんでね'

const AccountContext = createContext<AccountValue | null>(null)

/** ログイン必須で動いているときだけ値がある（テストで services を渡さなければ null） */
export function useAccount(): AccountValue | null {
  return useContext(AccountContext)
}

const defaultOnline = () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false)

const userOf = (p: AccountPhase): AuthUser | null => ('user' in p ? p.user : null)

/** ほかの タブに「この 端末の 持ち主（プレイヤー）が かわった」を しらせる */
const CHANNEL = 'elemon-account'
function openChannel(): BroadcastChannel | null {
  try {
    return typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL)
  } catch {
    return null
  }
}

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
  const channel = useRef<BroadcastChannel | null>(null)
  const announce = useCallback(() => {
    try {
      channel.current?.postMessage({ type: 'owner-changed' })
    } catch {
      // しらせられなくても よい（ほかの タブの 書きこみは write guard が とめる）
    }
  }, [])

  const [dataVersion, setDataVersion] = useState(0)
  const onPlayerDeleted = useRef<() => void>(() => {})
  const sync = useMemo(
    () =>
      createSync({
        store,
        remote,
        online,
        sessionUserId: () => userOf(phaseRef.current)?.id ?? null,
        onPulled: () => setDataVersion((n) => n + 1),
        onPlayerDeleted: () => onPlayerDeleted.current(),
      }),
    [store, remote, online],
  )
  const account = useMemo(() => createAccount({ store, auth, sync, remote }), [store, auth, sync, remote])

  const adopt = useCallback(
    async (user: AuthUser, playerId: string, choice: MigrateChoice) => {
      setPhase({ name: 'pulling', user })
      const ok = await account.adopt(user, playerId, choice).catch((e) => {
        console.warn('first login failed', e)
        return false
      })
      if (ok) {
        store.getSound().then((s) => sound.apply(s), () => {})
        announce()
      }
      setPhase(ok ? { name: 'ready', user, playerId, pullFirst: false } : { name: 'pull-failed', user, playerId, choice })
    },
    [account, store, sound, setPhase, announce],
  )

  /** プレイヤーを えらぶ（1人だけなら そのまま、いなければ つくる 画面） */
  const choosePlayer = useCallback(
    async (user: AuthUser, choice: MigrateChoice) => {
      setPhase({ name: 'pulling', user })
      let players: PlayerInfo[]
      try {
        if (!online()) throw new Error('offline')
        players = await account.listPlayers(user)
      } catch (e) {
        console.warn('list players failed', e)
        return setPhase({ name: 'players-failed', user, choice })
      }
      if (players.length === 1) return adopt(user, players[0].id, choice)
      setPhase({ name: 'players', user, players, choice })
    },
    [account, adopt, setPhase, online],
  )

  /**
   * 保護者の 同意を サーバーに 記録する（その メールで ログインした ときだけ。できなければ つぎの 起動で もう一度）。
   * begin が 2回 よばれても（コードの ログインと SIGNED_IN の 知らせ）1行だけに なるよう、送る まえに 消して 失敗したら もどす
   */
  const recordConsent = useCallback(
    (user: AuthUser) => {
      const c = getPendingConsent()
      if (!c || !user.email || c.email !== user.email.trim().toLowerCase()) return
      clearPendingConsent()
      remote.recordConsent({ kind: 'parent', policyVersion: c.policyVersion }).catch((e) => {
        console.warn('record consent failed; will retry', e)
        if (!getPendingConsent()) setPendingConsentRaw(c)
      })
    },
    [remote],
  )

  const begin = useCallback(
    async (init: AuthInitResult) => {
      const user = init.user
      if (!user) return setPhase({ name: 'signed-out', error: init.error })
      recordConsent(user)
      setPhase({ name: 'pulling', user })
      const d = await account.decide(user)
      switch (d.kind) {
        case 'owner': {
          const owner = await store.getOwner()
          return setPhase({ name: 'ready', user, playerId: owner?.playerId ?? user.id, pullFirst: true })
        }
        case 'ask':
          return setPhase({ name: 'ask', user })
        case 'other-owner':
          return setPhase({ name: 'other-owner', user, previous: d.previous, pending: d.pending })
        case 'other-wiped':
          setNotice(OTHER_WIPED_NOTICE)
          return choosePlayer(user, 'move')
        case 'fresh':
          return choosePlayer(user, 'move')
      }
    },
    [account, store, choosePlayer, setPhase, recordConsent],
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

  // いまの プレイヤーが ほかの 端末で 消されていた → 端末の 記録（もう 送れない）を 消して えらびなおす
  useEffect(() => {
    let handling = false
    onPlayerDeleted.current = () => {
      const p = phaseRef.current
      // 切りかえ・ログアウトの 途中は そちらで あつかう
      if (handling || paused.current || p.name !== 'ready') return
      handling = true
      paused.current = true
      const user = p.user
      store
        .wipeLocal()
        .then(() => {
          setNotice(PLAYER_DELETED_NOTICE)
          announce()
          return choosePlayer(user, 'move')
        })
        .catch((e) => console.warn('handling a deleted player failed', e))
        .finally(() => {
          handling = false
          paused.current = false
        })
    }
  }, [store, choosePlayer, announce])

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

  // ほかの タブで プレイヤーを 切りかえた・ログアウトした → この タブも 持ち主を 読みなおす
  useEffect(() => {
    const ch = openChannel()
    channel.current = ch
    if (!ch) return
    ch.onmessage = () => {
      const p = phaseRef.current
      if (p.name !== 'ready') return
      store.getOwner().then(
        (o) => {
          if (o && o.id === p.user.id && o.playerId === p.playerId) return
          begin({ user: p.user }).catch((e) => console.warn('login start failed', e))
        },
        () => {},
      )
    }
    return () => {
      ch.close()
      channel.current = null
    }
  }, [store, begin])

  // あそんでいる 間は、この タブの プレイヤーの 記録にしか 書かない（ほかの タブが 切りかえた あとの 書きこみを とめる）
  // いまの phase を その場で 読む（effect の 順番で 古い 確かめが 残らないように）。
  // ゲームの 画面が ない あいだ（ready 以外）は とめない
  useEffect(
    () =>
      store.setWriteGuard((o) => {
        const p = phaseRef.current
        return p.name !== 'ready' || (!!o && o.id === p.user.id && o.playerId === p.playerId)
      }),
    [store],
  )

  useEffect(() => {
    if (phase.name !== 'ready') return
    return startSyncLoop({ sync, pullFirst: phase.pullFirst, isPaused: () => paused.current })
  }, [phase, sync])

  const value = useMemo<AccountValue>(() => {
    const ready = () => {
      const p = phaseRef.current
      if (p.name !== 'ready') throw new Error('not ready')
      return p
    }
    return {
      phase,
      online,
      notice,
      dismissNotice: () => setNotice(null),
      async signIn() {
        await auth.signInWithGoogle()
      },
      sendEmailCode: (email) => auth.sendEmailCode(email.trim()),
      async verifyEmailCode(email, code) {
        const user = await auth.verifyEmailCode(email.trim(), code.trim())
        // SIGNED_IN の 知らせで もう 始まって いれば なにもしない
        if (userOf(phaseRef.current)?.id !== user.id) await begin({ user })
      },
      answer(choice) {
        if (phase.name === 'ask') void choosePlayer(phase.user, choice)
      },
      discardOther() {
        if (phase.name !== 'other-owner') return
        const user = phase.user
        void account.discardOther().then(
          () => choosePlayer(user, 'move'),
          (e) => console.warn('discard failed', e),
        )
      },
      async signOutOnly() {
        await account.signOutOnly()
        setPhase({ name: 'signed-out' })
      },
      retry() {
        if (phase.name === 'pull-failed') void adopt(phase.user, phase.playerId, phase.choice)
        else if (phase.name === 'players-failed') void choosePlayer(phase.user, phase.choice)
      },
      ackStorageWarning() {
        if (phase.name === 'storage-warning') void begin(phase.init)
      },
      pickPlayer(playerId) {
        if (phase.name === 'players') void adopt(phase.user, playerId, phase.choice)
      },
      async createAndPick(name) {
        if (phase.name !== 'players') return
        const p = await account.createPlayer(phase.user, name)
        await adopt(phase.user, p.id, phase.choice)
      },
      listPlayers: () => account.listPlayers(ready().user),
      addPlayer: (name) => account.createPlayer(ready().user, name),
      async renamePlayer(raw) {
        const name = cleanPlayerName(raw)
        if (!name) throw new Error('empty player name')
        await store.setPlayerName(name)
      },
      async switchPlayer(playerId, opts) {
        const { user } = ready()
        paused.current = true
        let r: SwitchResult
        try {
          r = await account.switchPlayer(user, playerId, opts)
        } finally {
          paused.current = false
        }
        if (r === 'done') {
          setNotice(null)
          store.getSound().then((s) => sound.apply(s), () => {})
          announce()
          setPhase({ name: 'ready', user, playerId, pullFirst: false })
        } else if (r === 'pull-failed') {
          announce()
          setPhase({ name: 'pull-failed', user, playerId, choice: 'move' })
        }
        return r
      },
      deletePlayer: (playerId) => account.deletePlayer(ready().user, playerId),
      async logout(opts) {
        paused.current = true
        let r: LogoutResult
        try {
          r = await account.logout(opts)
        } finally {
          paused.current = false
        }
        if (r === 'done') {
          setNotice(null)
          announce()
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
        announce()
        setPhase({ name: 'signed-out' })
      },
      deadLetterCount: () => store.deadLetterCount(),
      dataVersion,
    }
  }, [dataVersion, phase, online, notice, auth, adopt, choosePlayer, begin, account, store, sound, setPhase, announce])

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
      return <LoginFlow error={phase.error} />
    case 'ask':
      return <MigrateQuestion user={phase.user} onAnswer={a.answer} />
    case 'other-owner':
      return <OtherOwner previous={phase.previous} pending={phase.pending} onRelogin={a.signOutOnly} onDiscard={a.discardOther} />
    case 'players':
      return <PlayerSelect players={phase.players} onPick={a.pickPlayer} onCreate={a.createAndPick} onSignOut={() => void a.signOutOnly()} />
    case 'pulling':
      return <p className="screen">サーバーの きろくと あわせて いるよ…</p>
    case 'players-failed':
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
          {/* プレイヤーが かわったら ゲームの 画面を 作りなおす（前の 子の 読みこみを のこさない） */}
          <Fragment key={phase.playerId}>
            <Outlet />
          </Fragment>
        </>
      )
  }
}
