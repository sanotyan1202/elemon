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
  /** メールに ログインの コード（6けた）を 送る（はじめての アドレスなら アカウントを 作る）。失敗は AuthCodeError */
  sendEmailCode(email: string): Promise<void>
  /** 届いた コードで ログインする。失敗は AuthCodeError */
  verifyEmailCode(email: string, code: string): Promise<AuthUser>
  /** この端末だけログアウトする */
  signOut(): Promise<void>
  /** サーバーの自分の記録とアカウントを消す（delete_my_account） */
  deleteAccount(): Promise<void>
  /** セッションが切れた（ほかで消された・期限切れで更新できない）ときに呼ばれる。返すのは解除 */
  onSignedOut(cb: () => void): () => void
  /** ほかのタブなどでログインした（同じ人のセッション更新でも呼ばれることがある）。返すのは解除 */
  onSignedIn(cb: (user: AuthUser) => void): () => void
}

/**
 * メールの コードの 失敗。
 * network: ネットに つながらない、rate: 送りすぎ（しばらく 待つ）、invalid: コードが ちがう・期限ぎれ、
 * email: アドレスが 使えない、other: そのほか
 */
export class AuthCodeError extends Error {
  readonly reason: 'network' | 'rate' | 'invalid' | 'email' | 'other'
  constructor(reason: AuthCodeError['reason'], message: string) {
    super(message)
    this.name = 'AuthCodeError'
    this.reason = reason
  }
}

/** ログインとサーバー。AppContext に入っていればログイン必須で動く */
export interface AccountServices {
  auth: Auth
  remote: Remote
  /** 既定は navigator.onLine */
  online?: () => boolean
}
