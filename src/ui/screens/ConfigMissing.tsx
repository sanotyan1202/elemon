/** Supabase の URL・キーがビルドに入っていないとき */
export default function ConfigMissing() {
  return (
    <main className="screen">
      <h1>せってい が たりないよ</h1>
      <p role="alert">ログインの じゅんびが できて いないので、いまは あそべません。</p>
      <p className="config-note">
        つくる ひとへ: <code>.env.local</code> に <code>VITE_SUPABASE_URL</code> と <code>VITE_SUPABASE_ANON_KEY</code> を
        いれてから、もういちど ビルド してください（docs/supabase-setup.md）。
      </p>
    </main>
  )
}
