import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Outlet } from 'react-router-dom'
import { createAccount, type LogoutResult, type MigrateChoice } from '../sync/account'
import type { AccountServices, AuthInitResult, AuthUser } from '../sync/auth'
import { startSyncLoop } from '../sync/loop'
import { createSync } from '../sync/sync'
import { useApp } from './AppContext'
import Login from './screens/Login'
import MigrateQuestion from './screens/MigrateQuestion'
import StorageWarning from './screens/StorageWarning'

export type AccountPhase =
  | { name: 'starting' }
  /** IndexedDB が使えない（メモリだけ）。ログイン・同期の前に知らせる */
  | { name: 'storage-warning'; init: AuthInitResult }
  | { name: 'signed-out'; error?: 'login-failed' }
  /** 「この きろくを このアカウントに うつす？」 */
  | { name: 'ask'; user: AuthUser }
  | { name: 'pulling'; user: AuthUser }
  | { name: 'pull-failed'; user: AuthUser; choice: MigrateChoice }
  | { name: 'ready'; user: AuthUser; pullFirst: boolean }

export interface AccountValue {
  phase: AccountPhase
  online: () => boolean
  signIn(): Promise<void>
  answer(choice: MigrateChoice): void
  retry(): void
  ackStorageWarning(): void
  /** 'done' ならログイン画面へ */
  logout(opts?: { discardDeadLetters?: boolean }): Promise<LogoutResult>
  /** サーバーで消せなければ投げる */
  deleteAccount(): Promise<void>
  /** いまサーバーに送れない（受けつけられなかった）行の数 */
  deadLetterCount(): Promise<number>
}

const AccountContext = createContext<AccountValue | null>(null)

/** ログイン必須で動いているときだけ値がある（テストで services を渡さなければ null） */
export function useAccount(): AccountValue | null {
  return useContext(AccountContext)
}

const defaultOnline = () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false)

/**
 * ログインの状態を持つ。起動時に auth.init()（OAuth の戻り ?code= を受けてアドレスをきれいにする）が
 * 終わるまでは children（HashRouter）を描かない。
 */
export function AccountProvider({ services, children }: { services: AccountServices; children: ReactNode }) {
  const { store, sound } = useApp()
  const { auth, remote } = services
  const online = services.online ?? defaultOnline
  const sync = useMemo(() => createSync({ store, remote, online }), [store, remote, online])
  const account = useMemo(() => createAccount({ store, auth, sync }), [store, auth, sync])
  const [phase, setPhase] = useState<AccountPhase>({ name: 'starting' })
  const started = useRef(false)

  const adopt = useCallback(
    async (user: AuthUser, choice: MigrateChoice) => {
      setPhase({ name: 'pulling', user })
      const ok = await account.adopt(user, choice).catch((e) => {
        console.warn('first login failed', e)
        return false
      })
      if (ok) store.getSound().then((s) => sound.apply(s), () => {})
      setPhase(ok ? { name: 'ready', user, pullFirst: false } : { name: 'pull-failed', user, choice })
    },
    [account, store, sound],
  )

  const begin = useCallback(
    async (init: AuthInitResult) => {
      const user = init.user
      if (!user) return setPhase({ name: 'signed-out', error: init.error })
      if (await account.isOwner(user)) return setPhase({ name: 'ready', user, pullFirst: true })
      if (await account.needsMigrationQuestion(user)) return setPhase({ name: 'ask', user })
      return adopt(user, 'move')
    },
    [account, adopt],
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
  }, [auth, store, begin])

  useEffect(() => auth.onSignedOut(() => setPhase({ name: 'signed-out' })), [auth])

  useEffect(() => {
    if (phase.name !== 'ready') return
    return startSyncLoop({ sync, pullFirst: phase.pullFirst })
  }, [phase, sync])

  const value = useMemo<AccountValue>(
    () => ({
      phase,
      online,
      async signIn() {
        await auth.signInWithGoogle()
      },
      answer(choice) {
        if (phase.name === 'ask') void adopt(phase.user, choice)
      },
      retry() {
        if (phase.name === 'pull-failed') void adopt(phase.user, phase.choice)
      },
      ackStorageWarning() {
        if (phase.name === 'storage-warning') void begin(phase.init)
      },
      async logout(opts) {
        const r = await account.logout(opts)
        if (r === 'done') setPhase({ name: 'signed-out' })
        return r
      },
      async deleteAccount() {
        await account.deleteAccount()
        setPhase({ name: 'signed-out' })
      },
      deadLetterCount: () => store.deadLetterCount(),
    }),
    [phase, online, auth, adopt, begin, account, store],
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
      return <Outlet />
  }
}
