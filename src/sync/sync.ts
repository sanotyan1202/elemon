import type { OutboxEntry, Store } from '../storage/db'
import { TABLES, type RowOf, type TableName } from './rows'

/** サーバーの差し替え口。本物は supabase-js（user_id を付けて upsert する）、テストはメモリのにせもの */
export interface Remote {
  /** 主キー（user_id, id）で upsert する */
  upsert<T extends TableName>(table: T, rows: RowOf[T][]): Promise<void>
  /** 自分の行をすべて読む（RLS で自分の行だけ） */
  selectAll<T extends TableName>(table: T): Promise<unknown[]>
}

export interface FlushResult {
  /** 送る待ちが空になった */
  ok: boolean
  /** この flush で送れた行の数 */
  sent: number
  /** まだ送る待ちの行の数 */
  pending: number
}

export interface Sync {
  /** 送る待ちを積んだ順に送る。失敗したら残して、指数で待ってから再試行（force なら待たない） */
  flush(opts?: { force?: boolean }): Promise<FlushResult>
  /** サーバーの全行を読んで端末と合わせ、合わせた結果を送る。読めなければ false（端末はそのまま） */
  pullAndMerge(): Promise<boolean>
  pendingCount(): Promise<number>
  /** 次に送ってよいまでの待ち時間（ms、失敗が続いていなければ 0） */
  retryDelay(): number
}

export const BACKOFF_BASE_MS = 2000
export const BACKOFF_MAX_MS = 5 * 60_000
/** 1回の upsert で送る行の上限 */
const BATCH = 200
/** 送っている間に積まれた分も送るため、1回の flush で列を読みなおす上限 */
const MAX_ROUNDS = 5

/** failures 回続けて失敗したあとの待ち時間 */
export function backoffDelay(failures: number, base = BACKOFF_BASE_MS, max = BACKOFF_MAX_MS): number {
  if (failures <= 0) return 0
  return Math.min(max, base * 2 ** Math.min(failures - 1, 30))
}

/** 積んだ順のまま、同じ表が続く分を1回の upsert にまとめる */
function batches(entries: OutboxEntry[]): OutboxEntry[][] {
  const out: OutboxEntry[][] = []
  for (const e of entries) {
    const last = out[out.length - 1]
    if (last && last[0].table === e.table && last.length < BATCH) last.push(e)
    else out.push([e])
  }
  return out
}

export function createSync(opts: {
  store: Store
  remote: Remote
  online: () => boolean
  now?: () => number
  baseDelayMs?: number
  maxDelayMs?: number
}): Sync {
  const { store, remote, online } = opts
  const now = opts.now ?? Date.now
  let failures = 0
  let nextAttemptAt = 0
  let running: Promise<FlushResult> | null = null

  const retryDelay = () => backoffDelay(failures, opts.baseDelayMs, opts.maxDelayMs)

  async function run(force: boolean): Promise<FlushResult> {
    let sent = 0
    if (!online() || (!force && now() < nextAttemptAt)) return { ok: false, sent, pending: await store.outboxCount() }
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const entries = await store.outboxEntries()
      if (entries.length === 0) break
      for (const batch of batches(entries)) {
        try {
          await remote.upsert(batch[0].table, batch.map((e) => e.row) as RowOf[TableName][])
        } catch (e) {
          // 送れなかった分（とそのあと）は列に残す
          failures++
          nextAttemptAt = now() + retryDelay()
          console.warn('sync: upsert failed; will retry', e)
          return { ok: false, sent, pending: await store.outboxCount() }
        }
        await store.removeOutbox(batch.map((e) => e.seq))
        sent += batch.length
      }
    }
    failures = 0
    nextAttemptAt = 0
    const pending = await store.outboxCount()
    return { ok: pending === 0, sent, pending }
  }

  function flush(o: { force?: boolean } = {}): Promise<FlushResult> {
    if (!running) running = run(!!o.force).finally(() => (running = null))
    return running
  }

  async function pullAndMerge(): Promise<boolean> {
    if (!online()) return false
    // 先に全部読む（途中で失敗したら端末は何も変えない）
    let all: [TableName, unknown[]][]
    try {
      all = await Promise.all(TABLES.map(async (t) => [t, await remote.selectAll(t)] as [TableName, unknown[]]))
    } catch (e) {
      console.warn('sync: pull failed', e)
      return false
    }
    for (const [t, rows] of all) await store.mergeRemote(t, rows)
    await flush({ force: true })
    return true
  }

  return { flush, pullAndMerge, pendingCount: () => store.outboxCount(), retryDelay }
}
