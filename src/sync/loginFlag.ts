/**
 * 「ログインの きのう」の スイッチ（1か所）。VITE_ENABLE_LOGIN=false で ビルドすると、
 * Google ログインの 画面・ボタンと サーバーとの 同期が すべて なくなる（Supabase には 一度も つながず、
 * supabase-js も ビルドに 入らない）。Google Play 用の ビルドで ログインが 問題に なったときに 使う。既定は オン。
 * 消せるのは ちょうど "false" だけ（App.tsx の 読みこみの 切りかえと そろえる）
 */
export function loginEnabled(
  // import.meta.env まるごとでは なく この 値だけ（ほかの VITE_ の 値を ビルドに 入れない）
  env: { VITE_ENABLE_LOGIN?: unknown } = { VITE_ENABLE_LOGIN: import.meta.env.VITE_ENABLE_LOGIN },
): boolean {
  return env.VITE_ENABLE_LOGIN !== 'false'
}
