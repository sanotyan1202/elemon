import { isGuestOwner, type OutboxEntry, type Store } from '../storage/db'
import { isMetRowId, TABLES, type RowOf, type TableName } from './rows'

/** サーバーから 読んだ 全部の 行（だれとして 読んだか つき） */
export interface RemoteSnapshot {
  who: string | undefined
  tables: [TableName, unknown[]][]
}

/** サーバーに ある 記録の 数（保護者が ログインした とき、ゲストの 記録を どう するか きめる） */
export interface RemoteSummary {
  /** どの 表にも 行が ない */
  empty: boolean
  /** なかまに した モンスター（`met:` の 行を のぞく） */
  creatures: number
  stages: number
  tests: number
}

/**
 * サーバーのエラー。
 * - temporary: ネットが切れた・サーバーの 5xx・ログインの期限切れなど。待ってから同じ行を送りなおす
 * - permanent: 制約違反・型ちがいなど、送りなおしても通らない。1行ずつ送りなおし、通らない行は脇に置く
 * RemoteError でないエラーは temporary とみなす
 */
export class RemoteError extends Error {
  /** blocked: いまのセッションの人が、送ろうとした記録の持ち主とちがう（送らない・読まない。送りなおしもしない） */
  readonly kind: 'temporary' | 'permanent' | 'blocked'
  /** ログインが切れている（更新もできなかった）。temporary のときだけ意味がある */
  readonly auth: boolean
  constructor(kind: 'temporary' | 'permanent' | 'blocked', message: string, opts: { auth?: boolean } = {}) {
    super(message)
    this.name = 'RemoteError'
    this.kind = kind
    this.auth = !!opts.auth
  }
}

const isPermanent = (e: unknown) => e instanceof RemoteError && e.kind === 'permanent'

/** サーバーの差し替え口。本物は supabase-js（user_id を付けて upsert する）、テストはメモリのにせもの */
export interface RemoteCallOptions {
  /**
   * この人の記録として送る・読む。いまのセッションの人がちがえば（別のタブで別の人がログインしたなど）
   * 送らずに RemoteError('blocked') を投げる。確かめは1回ごとの送信の直前
   */
  expectedUserId?: string
}

export interface Remote {
  /** 主キー（user_id, id）で upsert する。失敗は RemoteError で投げる */
  upsert<T extends TableName>(table: T, rows: RowOf[T][], opts?: RemoteCallOptions): Promise<void>
  /** 自分の行をすべて読む（RLS で自分の行だけ） */
  selectAll<T extends TableName>(table: T, opts?: RemoteCallOptions): Promise<unknown[]>
}

export interface FlushResult {
  /** 送る待ちが空になった */
  ok: boolean
  /** この flush で送れた行の数 */
  sent: number
  /** まだ送る待ちの行の数 */
  pending: number
  /** サーバーが受けつけず、送れない行の置き場に移した数 */
  rejected: number
  /**
   * 送りきれなかった理由（ok のときは無い）。
   * offline: ネットがない／待ち時間中、auth: ログインが切れている、error: そのほかの一時的な失敗、
   * blocked: 端末の記録の持ち主と、いまログインしている人がちがう（送らない）
   */
  reason?: 'offline' | 'auth' | 'error' | 'blocked'
}

export interface Sync {
  /** 送る待ちを積んだ順に送る。失敗したら残して、指数で待ってから再試行（force なら待たない） */
  flush(opts?: { force?: boolean }): Promise<FlushResult>
  /** サーバーの全行を読んで端末と合わせ、合わせた結果を送る。読めなければ false（端末はそのまま） */
  pullAndMerge(): Promise<boolean>
  /** サーバーの 全部の 行を 読む（端末は かえない）。読めなければ・持ち主が ちがえば null */
  fetchAll(): Promise<RemoteSnapshot | null>
  /** 読んだ 行を 端末と 合わせて 送る（持ち主・ログインが 読んだ ときと かわって いれば false） */
  mergeSnapshot(snap: RemoteSnapshot): Promise<boolean>
  pendingCount(): Promise<number>
  /** サーバーの 記録の 数を 読む（端末は かえない）。読めなければ・持ち主が ちがえば null */
  remoteSummary(): Promise<RemoteSummary | null>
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
  /**
   * いまログインしている人の id。渡すと、ほかの人の記録をまちがって送らないよう
   * flush は「端末の記録の持ち主 = この人」のときだけ、pullAndMerge は「持ち主なし か この人」のときだけ動く
   */
  sessionUserId?: () => string | null
}): Sync {
  const { store, remote, online } = opts
  const now = opts.now ?? Date.now
  let failures = 0
  let nextAttemptAt = 0
  let lastReason: FlushResult['reason'] = 'error'
  let running: Promise<FlushResult> | null = null
  let forcedAfter: Promise<FlushResult> | null = null

  const retryDelay = () => backoffDelay(failures, opts.baseDelayMs, opts.maxDelayMs)

  /**
   * 持ち主の確かめ。送る・読む相手の id を返す（null は止める）。
   * sessionUserId がなければ（テスト・ログインなし）確かめずに undefined
   */
  const expectedUser = async (allowNoOwner: boolean): Promise<string | null | undefined> => {
    if (!opts.sessionUserId) return undefined
    const me = opts.sessionUserId()
    if (!me) return null
    const owner = await store.getOwner()
    // ゲストの 記録は 送らない（読むのは、ログインした 人に むすびつける まえの 確かめと 合わせだけ）
    if (owner && !isGuestOwner(owner)) return owner.id === me ? me : null
    return allowNoOwner ? me : null
  }
  const ownerCheck = async (allowNoOwner: boolean) => (await expectedUser(allowNoOwner)) !== null
  const callOpts = (id: string | undefined) => (id === undefined ? undefined : { expectedUserId: id })

  async function run(force: boolean): Promise<FlushResult> {
    let sent = 0
    let rejected = 0
    const stopped = async (reason: FlushResult['reason']): Promise<FlushResult> => ({
      ok: false,
      sent,
      rejected,
      pending: await store.outboxCount(),
      reason,
    })
    if (!online()) return stopped('offline')
    if (!force && now() < nextAttemptAt) return stopped(lastReason)
    if (!(await ownerCheck(false))) {
      const pending = await store.outboxCount()
      if (pending === 0) return { ok: true, sent, rejected, pending }
      console.warn('sync: the local records belong to another user; not sending')
      return { ok: false, sent, rejected, pending, reason: 'blocked' }
    }

    // 1回分ごとに持ち主を確かめなおし、その人の記録としてだけ送る（Remote もセッションの人を送る直前に確かめる）
    let expected: string | undefined
    const upsert = (entries: OutboxEntry[]) =>
      remote.upsert(entries[0].table, entries.map((e) => e.row) as RowOf[TableName][], callOpts(expected))
    const done = async (entries: OutboxEntry[]) => {
      await store.removeOutbox(entries.map((e) => e.seq))
      sent += entries.length
    }
    const setAside = async (entry: OutboxEntry, e: unknown) => {
      console.warn('sync: the server rejected a row; setting it aside', entry.table, entry.key, e)
      await store.moveToDeadLetter([entry.seq], e instanceof Error ? e.message : String(e))
      rejected++
    }
    /** 1まとまりを送る。一時的な失敗は投げる（そこで止めて、残りは列に残す） */
    const sendBatch = async (batch: OutboxEntry[]): Promise<void> => {
      try {
        await upsert(batch)
        await done(batch)
        return
      } catch (e) {
        if (!isPermanent(e)) throw e
        if (batch.length === 1) return setAside(batch[0], e)
      }
      // なおせない失敗: どの行が悪いか分からないので1行ずつ送りなおす
      for (const entry of batch) {
        try {
          await upsert([entry])
          await done([entry])
        } catch (e) {
          if (!isPermanent(e)) throw e
          await setAside(entry, e)
        }
      }
    }

    try {
      for (let round = 0; round < MAX_ROUNDS; round++) {
        const entries = await store.outboxEntries()
        if (entries.length === 0) break
        for (const batch of batches(entries)) {
          const who = await expectedUser(false)
          if (who === null) throw new RemoteError('blocked', 'the local records belong to another user')
          expected = who
          await sendBatch(batch)
        }
      }
    } catch (e) {
      // 送れなかった分（とそのあと）は列に残す
      if (e instanceof RemoteError && e.kind === 'blocked') {
        console.warn('sync: not sending; the session user is not the owner of the local records', e)
        return stopped('blocked')
      }
      failures++
      nextAttemptAt = now() + retryDelay()
      console.warn('sync: upsert failed; will retry', e)
      lastReason = e instanceof RemoteError && e.auth ? 'auth' : 'error'
      return stopped(lastReason)
    }
    failures = 0
    nextAttemptAt = 0
    const pending = await store.outboxCount()
    return pending === 0 ? { ok: true, sent, rejected, pending } : { ok: false, sent, rejected, pending, reason: 'error' }
  }

  function flush(o: { force?: boolean } = {}): Promise<FlushResult> {
    if (running) {
      if (!o.force) return running
      // 走っているのが待ち時間で何もしなかった回かもしれないので、force はそのあとにもう1回走らせる（捨てない）
      if (!forcedAfter) {
        forcedAfter = running
          .catch(() => undefined)
          .then(() => {
            forcedAfter = null
            return flush({ force: true })
          })
      }
      return forcedAfter
    }
    running = run(!!o.force).finally(() => (running = null))
    return running
  }

  /** サーバーの 全部の 行を 読む（端末は かえない）。読めなければ・持ち主が ちがえば null */
  async function fetchAll(): Promise<RemoteSnapshot | null> {
    if (!online()) return null
    // ほかの人の記録が入った端末に、この人のサーバーの記録を混ぜない
    const who = await expectedUser(true)
    if (who === null) {
      console.warn('sync: the local records belong to another user; not pulling')
      return null
    }
    try {
      const tables = await Promise.all(TABLES.map(async (t) => [t, await remote.selectAll(t, callOpts(who))] as [TableName, unknown[]]))
      return { who, tables }
    } catch (e) {
      console.warn('sync: pull failed', e)
      return null
    }
  }

  async function mergeSnapshot(snap: RemoteSnapshot): Promise<boolean> {
    // 読んでいる間に持ち主・ログインが変わっていたら混ぜない
    if ((await expectedUser(true)) !== snap.who) return false
    for (const [t, rows] of snap.tables) await store.mergeRemote(t, rows)
    await flush({ force: true })
    return true
  }

  async function pullAndMerge(): Promise<boolean> {
    // 先に全部読む（途中で失敗したら端末は何も変えない）
    const snap = await fetchAll()
    return snap ? mergeSnapshot(snap) : false
  }

  async function remoteSummary(): Promise<RemoteSummary | null> {
    if (!online()) return null
    const who = await expectedUser(true)
    if (who === null) return null
    try {
      const all = new Map(await Promise.all(TABLES.map(async (t) => [t, await remote.selectAll(t, callOpts(who))] as const)))
      const count = (t: TableName) => all.get(t)?.length ?? 0
      const caught = (all.get('creatures') ?? []).filter((r) => {
        const id = (r as { id?: unknown }).id
        return typeof id === 'string' && !isMetRowId(id)
      }).length
      return {
        empty: TABLES.every((t) => count(t) === 0),
        creatures: caught,
        stages: count('stage_progress'),
        tests: count('test_records'),
      }
    } catch (e) {
      console.warn('sync: reading the server summary failed', e)
      return null
    }
  }

  return { flush, pullAndMerge, fetchAll, mergeSnapshot, pendingCount: () => store.outboxCount(), remoteSummary, retryDelay }
}
