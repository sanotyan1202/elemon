import type { Remote } from './sync'

export interface AuthUser {
  id: string
  email: string | null
}

export interface AuthInitResult {
  user: AuthUser | null
  /** ネットがなくてセッションを確かめられず、前にログインしていた人のまま続ける */
  offline?: boolean
  /** Google から戻ってきたがログインできなかった */
  error?: 'login-failed'
}

/** ログインの差し替え口。本物は supabase-js（src/sync/supabase.ts）、テストはにせもの */
export interface Auth {
  /** 起動時に1回。OAuth の戻り（?code=）を受けて、アドレスから ?… を消し、今のユーザーを返す */
  init(): Promise<AuthInitResult>
  /** Google のページへ移る（戻るとページが読みなおされる） */
  signInWithGoogle(): Promise<void>
  /** この端末だけログアウトする */
  signOut(): Promise<void>
  /** サーバーの自分の記録とアカウントを消す（delete_my_account） */
  deleteAccount(): Promise<void>
  /** セッションが切れた（ほかで消された・期限切れで更新できない）ときに呼ばれる。返すのは解除 */
  onSignedOut(cb: () => void): () => void
  /** ほかのタブなどでログインした（同じ人のセッション更新でも呼ばれることがある）。返すのは解除 */
  onSignedIn(cb: (user: AuthUser) => void): () => void
}

/** ログインとサーバー。AppContext に入っていればログイン必須で動く */
export interface AccountServices {
  auth: Auth
  remote: Remote
  /** 既定は navigator.onLine */
  online?: () => boolean
}
