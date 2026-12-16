import { useEffect, useState } from 'react'

/**
 * 端末の 記録の あつかいの 版。あつかいが かわる たびに 1 ふやす。
 * 1: ログイン必須の ころ（ゲストを 知らない） / 2: ログインは 任意（ゲスト・あずかりの 記録）
 */
export const DATA_VERSION = 2

const CHANNEL = 'elemon-version'

interface ChannelLike {
  postMessage(msg: unknown): void
  addEventListener(type: 'message', cb: (e: MessageEvent) => void): void
  removeEventListener(type: 'message', cb: (e: MessageEvent) => void): void
  close(): void
}

/**
 * ほかの タブに 自分の 版を 知らせ、もっと 新しい 版の タブが ひらいたら onNewer を 呼ぶ。
 * 注意: この しくみより 前の 版（1）の タブには とどかない（README・レポートに 記録）
 */
export function startVersionWatch(
  onNewer: () => void,
  open: () => ChannelLike | null = () => (typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL)),
  version = DATA_VERSION,
): () => void {
  let ch: ChannelLike | null = null
  try {
    ch = open()
  } catch {
    ch = null
  }
  if (!ch) return () => {}
  const onMessage = (e: MessageEvent) => {
    const v = (e.data as { version?: unknown } | null)?.version
    if (typeof v === 'number' && v > version) onNewer()
  }
  ch.addEventListener('message', onMessage)
  ch.postMessage({ type: 'hello', version })
  return () => {
    ch.removeEventListener('message', onMessage)
    ch.close()
  }
}

/** 新しい 版の タブが ひらいたら、この（古い）タブは 記録を 書かないよう ひらきなおして もらう */
export default function VersionWatch() {
  const [outdated, setOutdated] = useState(false)
  useEffect(() => startVersionWatch(() => setOutdated(true)), [])
  if (!outdated) return null
  return (
    <div className="confirm" role="alertdialog" aria-label="あたらしい バージョン">
      <div className="confirm-box">
        <p>あたらしい バージョンに なったよ。がめんを ひらきなおしてね</p>
        <button type="button" className="btn primary" onClick={() => window.location.reload()}>
          ひらきなおす
        </button>
      </div>
    </div>
  )
}
