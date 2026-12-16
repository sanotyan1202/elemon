/**
 * 「ログインの きのう」の スイッチ（1か所）。VITE_ENABLE_LOGIN=false で ビルドすると、
 * Google ログインの 画面・ボタンと サーバーとの 同期が すべて なくなる（Supabase には 一度も つながない）。
 * Google Play 用の ビルドで ログインが 問題に なったときに 使う。既定は オン
 */
export function loginEnabled(env: Record<string, unknown> = import.meta.env): boolean {
  const v = env.VITE_ENABLE_LOGIN
  if (typeof v !== 'string') return true
  return !['false', '0', 'off', 'no'].includes(v.trim().toLowerCase())
}
