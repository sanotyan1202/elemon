/** IndexedDB が使えない（プライベート ブラウズなど）ときに、ログインの前に知らせる */
export default function StorageWarning({ onContinue }: { onContinue: () => void }) {
  return (
    <main className="screen">
      <h1>ちゅうい</h1>
      <p className="notice" role="alert">
        この ブラウザでは、この たんまつに きろくを のこせないよ（プライベート ブラウズ など）。
        ログイン すれば サーバーには おくるけど、ネットが きれている あいだの きろくは、とじると きえて しまうよ。
      </p>
      <button type="button" className="btn primary" onClick={onContinue}>
        わかった、つづける
      </button>
    </main>
  )
}
