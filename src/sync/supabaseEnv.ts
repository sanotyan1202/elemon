/**
 * Supabase の 設定を 読む（supabase-js を 読みこまない 軽い ところ。ログインなしの ビルドに supabase-js を 入れないため）
 */
export interface SupabaseConfig {
  url: string
  /** 公開してよいキー（anon key / sb_publishable_…）。secret / service role キーは入れない */
  key: string
}

/**
 * .env.local の VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY。どちらか無ければ null。
 * 注意: VITE_ で始まる値はすべてビルドに埋めこまれ、だれでも読める。
 * service_role キー・sb_secret_… キー・Google のクライアント シークレットなどの秘密を VITE_ の変数に入れてはいけない
 */
export function readSupabaseEnv(
  env: Record<string, unknown> = {
    VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL,
    VITE_SUPABASE_ANON_KEY: import.meta.env.VITE_SUPABASE_ANON_KEY,
  },
): SupabaseConfig | null {
  const url = typeof env.VITE_SUPABASE_URL === 'string' ? env.VITE_SUPABASE_URL.trim() : ''
  const key = typeof env.VITE_SUPABASE_ANON_KEY === 'string' ? env.VITE_SUPABASE_ANON_KEY.trim() : ''
  return url && key ? { url, key } : null
}
