/** IndexedDB が使えない（プライベート ブラウズなど）ときに、あそぶ前に知らせる */
export default function StorageWarning({ onContinue }: { onContinue: () => void }) {
  return (
    <main className="screen">
      <h1>ちゅうい</h1>
      <p className="notice" role="alert">
        この ブラウザでは、この たんまつに きろくを のこせないよ（プライベート ブラウズ など）。
        アプリを とじると、きろくが きえて しまうよ。
      </p>
      <button type="button" className="btn primary" onClick={onContinue}>
        わかった、つづける
      </button>
    </main>
  )
}
