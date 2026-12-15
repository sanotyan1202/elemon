import type { Sync } from './sync'

export const SYNC_INTERVAL_MS = 5000

/**
 * ログイン中に同期を回す。
 * - はじめに（pullFirst なら）サーバーと合わせる。できなければ、つながったときや次の見回りでもう一度
 * - 'online' になったら、待ち時間を気にせず送る
 * - 5秒ごとに、送る待ちがあれば送る（失敗が続けば sync の待ち時間に従う）
 * - アプリが隠れるときに送る
 * 返すのは止める関数
 */
export function startSyncLoop(opts: {
  sync: Sync
  pullFirst: boolean
  intervalMs?: number
  /** true の間は何もしない（アカウントを消している間など） */
  isPaused?: () => boolean
  target?: Pick<Window, 'addEventListener' | 'removeEventListener'>
  doc?: Pick<Document, 'addEventListener' | 'removeEventListener' | 'visibilityState'>
}): () => void {
  const { sync } = opts
  const target = opts.target ?? window
  const doc = opts.doc ?? document
  let pulled = !opts.pullFirst
  let pulling = false
  let stopped = false
  const idle = () => stopped || !!opts.isPaused?.()

  const warn = (e: unknown) => console.warn('sync loop', e)

  const pull = async () => {
    if (pulling || idle()) return
    pulling = true
    try {
      pulled = await sync.pullAndMerge()
    } finally {
      pulling = false
    }
  }

  const tick = async () => {
    if (idle()) return
    if (!pulled) return pull()
    if ((await sync.pendingCount()) > 0) await sync.flush()
  }

  const onOnline = () => {
    if (idle()) return
    if (!pulled) pull().catch(warn)
    else sync.flush({ force: true }).catch(warn)
  }
  const onVisibility = () => {
    if (!idle() && doc.visibilityState === 'hidden') sync.flush({ force: true }).catch(warn)
  }

  target.addEventListener('online', onOnline)
  doc.addEventListener('visibilitychange', onVisibility)
  const timer = setInterval(() => tick().catch(warn), opts.intervalMs ?? SYNC_INTERVAL_MS)
  tick().catch(warn)

  return () => {
    stopped = true
    clearInterval(timer)
    target.removeEventListener('online', onOnline)
    doc.removeEventListener('visibilitychange', onVisibility)
  }
}
