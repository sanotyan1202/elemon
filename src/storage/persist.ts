/**
 * ブラウザに「この サイトの データを かってに けさないで」と たのむ（navigator.storage.persist）。
 * ログインしない（ゲストの）記録は 端末だけに あるので、ブラウザの 自動削除を さけたい。
 * けっかは localStorage に 記録し、保護者の 画面で 見せる。
 */

export type PersistState = 'granted' | 'denied' | 'unsupported' | 'error'

export interface PersistRecord {
  state: PersistState
  /** たのんだ 日時（ms） */
  at: number
}

const KEY = 'elemon-persist'

type StorageManagerLike = Pick<StorageManager, 'persist'> & Partial<Pick<StorageManager, 'persisted'>>

function local(): Storage | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

function save(r: PersistRecord): void {
  try {
    local()?.setItem(KEY, JSON.stringify(r))
  } catch {
    // 記録できなくても つづける
  }
}

export function readPersistRecord(): PersistRecord | null {
  try {
    const raw = local()?.getItem(KEY)
    if (!raw) return null
    const r = JSON.parse(raw) as Partial<PersistRecord>
    const states: PersistState[] = ['granted', 'denied', 'unsupported', 'error']
    return r && states.includes(r.state as PersistState) && typeof r.at === 'number' ? { state: r.state as PersistState, at: r.at } : null
  } catch {
    return null
  }
}

let inflight: Promise<PersistState> | null = null

/**
 * 永続ストレージを たのむ（起動時と、さいしょに 記録を 書いた とき）。すでに みとめられて いれば たのまない。
 * 失敗しても 投げない。けっかを 記録して かえす
 */
export function requestPersist(
  storage: StorageManagerLike | undefined = typeof navigator === 'undefined' ? undefined : navigator.storage,
  now: () => number = Date.now,
): Promise<PersistState> {
  if (inflight) return inflight
  const run = async (): Promise<PersistState> => {
    if (!storage || typeof storage.persist !== 'function') return 'unsupported'
    try {
      if (typeof storage.persisted === 'function' && (await storage.persisted())) return 'granted'
      return (await storage.persist()) ? 'granted' : 'denied'
    } catch {
      return 'error'
    }
  }
  inflight = run()
    .then((state) => {
      save({ state, at: now() })
      return state
    })
    .finally(() => {
      inflight = null
    })
  return inflight
}
