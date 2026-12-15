import type { Auth, AuthInitResult, AuthUser } from '../../src/sync/auth'

/** テスト用のにせのログイン（ネットに出ない） */
export function createFakeAuth(start: AuthInitResult = { user: null }) {
  let state = start
  const listeners = new Set<() => void>()
  const signInListeners = new Set<(u: AuthUser) => void>()
  const fake = {
    calls: { signIn: 0, signOut: 0, deleteAccount: 0 },
    /** deleteAccount を失敗させる */
    failDelete: false,
    /** signInWithGoogle で戻ってきたことにする人（null なら何もしない） */
    nextUser: null as AuthUser | null,
    async init() {
      return state
    },
    async signInWithGoogle() {
      fake.calls.signIn++
    },
    async signOut() {
      fake.calls.signOut++
      state = { user: null }
    },
    async deleteAccount() {
      fake.calls.deleteAccount++
      if (fake.failDelete) throw new Error('offline')
    },
    onSignedOut(cb: () => void) {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    onSignedIn(cb: (u: AuthUser) => void) {
      signInListeners.add(cb)
      return () => signInListeners.delete(cb)
    },
    /** ほかのタブでログインしたことにする */
    signInElsewhere(u: AuthUser) {
      state = { user: u }
      for (const l of signInListeners) l(u)
    },
    /** ほかの所でセッションが切れたことにする */
    expire() {
      state = { user: null }
      for (const l of listeners) l()
    },
  }
  return fake satisfies Auth
}

export const alice: AuthUser = { id: 'user-alice', email: 'alice@example.com' }
export const bob: AuthUser = { id: 'user-bob', email: 'bob@example.com' }
