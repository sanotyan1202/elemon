import type { OutboxEntry, Store } from '../storage/db'
import { TABLES, type RowOf, type TableName } from './rows'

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
  /** Postgres の エラーコード（わかる とき） */
  readonly code?: string
  constructor(kind: 'temporary' | 'permanent' | 'blocked', message: string, opts: { auth?: boolean; code?: string } = {}) {
    super(message)
    this.name = 'RemoteError'
    this.kind = kind
    this.auth = !!opts.auth
    this.code = opts.code
  }
}

const isPermanent = (e: unknown) => e instanceof RemoteError && e.kind === 'permanent'

/** その プレイヤーは サーバーで 消されている（23503: 消した プレイヤーへの 行・消した プレイヤーを 作りなおそうとした） */
export const PLAYER_DELETED_CODE = '23503'
export const isPlayerDeleted = (e: unknown) => isPermanent(e) && (e as RemoteError).code === PLAYER_DELETED_CODE

/** サーバーの差し替え口。本物は supabase-js（user_id・player_id を付けて upsert する）、テストはメモリのにせもの */
export interface RemoteCallOptions {
  /**
   * この人の記録として送る・読む。いまのセッションの人がちがえば（別のタブで別の人がログインしたなど）
   * 送らずに RemoteError('blocked') を投げる。確かめは1回ごとの送信の直前
   */
  expectedUserId?: string
  /** どの プレイヤーの 記録か（本物では いる。1人目の プレイヤーの id は アカウントの id） */
  playerId?: string
}

/** サーバーの プレイヤー（players 表の 1行） */
export interface PlayerInfo {
  id: string
  /** なまえ（ニックネーム）。古い アプリから 来た 行などで 無いことがある */
  name: string | null
  /** つくった 日時（ms。ならべる ため） */
  createdAt: number
}

export interface Remote {
  /** 主キー（user_id, player_id, id）で upsert する。失敗は RemoteError で投げる */
  upsert<T extends TableName>(table: T, rows: RowOf[T][], opts?: RemoteCallOptions): Promise<void>
  /** そのプレイヤーの行をすべて読む（RLS で自分の行だけ） */
  selectAll<T extends TableName>(table: T, opts?: RemoteCallOptions): Promise<unknown[]>
  /** このアカウントの プレイヤー（つくった 順） */
  listPlayers(opts?: RemoteCallOptions): Promise<PlayerInfo[]>
  /**
   * 送る まえに プレイヤーの 行が サーバーに あるように する（無ければ 作る。ほかの 列は そのまま）。
   * 消された プレイヤーなら RemoteError（permanent, code 23503）
   */
  ensurePlayer(playerId: string, opts?: RemoteCallOptions): Promise<void>
  /** プレイヤーを つくる（なまえを 変えるのにも 使える。ほかの 列は そのまま） */
  savePlayer(p: { id: string; name: string; nameAt: number }, opts?: RemoteCallOptions): Promise<void>
  /** プレイヤーと その記録を 消す（サーバーでは もう よみがえらない） */
  deletePlayer(id: string, opts?: RemoteCallOptions): Promise<void>
  /** 保護者の 同意を 記録する（日時は サーバーの 時刻） */
  recordConsent(c: { kind: 'parent'; policyVersion: string }): Promise<void>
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
  reason?: 'offline' | 'auth' | 'error' | 'blocked' | 'deleted'
}

export interface Sync {
  /** 送る待ちを積んだ順に送る。失敗したら残して、指数で待ってから再試行（force なら待たない） */
  flush(opts?: { force?: boolean }): Promise<FlushResult>
  /**
   * サーバーの全行（その プレイヤーの 分）を読んで端末と合わせ、合わせた結果を送る。読めなければ false（端末はそのまま）。
   * playerId は 持ち主が まだ ないときに 読む プレイヤー（はぶくと 持ち主の プレイヤー、持ち主も なければ 1人目）
   */
  pullAndMerge(playerId?: string): Promise<boolean>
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
  /**
   * いまログインしている人の id。渡すと、ほかの人の記録をまちがって送らないよう
   * flush は「端末の記録の持ち主 = この人」のときだけ、pullAndMerge は「持ち主なし か この人（と その プレイヤー）」のときだけ動く。
   * 送る・読む 相手の プレイヤーは 持ち主の playerId（持ち主が まだ ないときは pullAndMerge に わたした プレイヤー）
   */
  sessionUserId?: () => string | null
  /** いまの プレイヤーが サーバーで 消されていた（送る待ちは 消さずに 止める。どうするかは 呼んだ がわ） */
  onPlayerDeleted?: () => void
  /** サーバーの 記録を 読んで 合わせ終えた（表示の 計算しなおし用） */
  onPulled?: () => void
}): Sync {
  const { store, remote, online } = opts
  const now = opts.now ?? Date.now
  let failures = 0
  let nextAttemptAt = 0
  let lastReason: FlushResult['reason'] = 'error'
  /** 行が ある ことを 確かめた プレイヤー（人/プレイヤー） */
  const ensured = new Set<string>()
  let running: Promise<FlushResult> | null = null
  let forcedAfter: Promise<FlushResult> | null = null

  const retryDelay = () => backoffDelay(failures, opts.baseDelayMs, opts.maxDelayMs)

  type Target = { userId: string; playerId: string }
  /**
   * 持ち主の確かめ。送る・読む相手（人と プレイヤー）を返す（null は止める）。
   * sessionUserId がなければ（テスト・ログインなし）確かめずに undefined。
   * pullPlayer: 持ち主が まだ ないとき（はじめて この端末で あそぶ）に 読む プレイヤー。持ち主が いれば その プレイヤーと 同じで ないと 止める
   */
  const expectedTarget = async (allowNoOwner: boolean, pullPlayer?: string): Promise<Target | null | undefined> => {
    if (!opts.sessionUserId) return undefined
    const me = opts.sessionUserId()
    if (!me) return null
    const owner = await store.getOwner()
    if (owner) {
      if (owner.id !== me) return null
      if (pullPlayer !== undefined && owner.playerId !== pullPlayer) return null
      return { userId: me, playerId: owner.playerId }
    }
    return allowNoOwner ? { userId: me, playerId: pullPlayer ?? me } : null
  }
  const sameTarget = (a: Target | null | undefined, b: Target | null | undefined) =>
    a === b || (!!a && !!b && a.userId === b.userId && a.playerId === b.playerId)
  const ownerCheck = async (allowNoOwner: boolean) => (await expectedTarget(allowNoOwner)) !== null
  const callOpts = (t: Target | undefined) => (t === undefined ? undefined : { expectedUserId: t.userId, playerId: t.playerId })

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
    let expected: Target | undefined
    const ensure = async (t: Target | undefined) => {
      if (!t) return
      const k = `${t.userId}/${t.playerId}`
      if (ensured.has(k)) return
      await remote.ensurePlayer(t.playerId, callOpts(t))
      ensured.add(k)
    }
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
        if (!isPermanent(e) || isPlayerDeleted(e)) throw e
        if (batch.length === 1) return setAside(batch[0], e)
      }
      // なおせない失敗: どの行が悪いか分からないので1行ずつ送りなおす
      for (const entry of batch) {
        try {
          await upsert([entry])
          await done([entry])
        } catch (e) {
          if (!isPermanent(e) || isPlayerDeleted(e)) throw e
          await setAside(entry, e)
        }
      }
    }

    try {
      for (let round = 0; round < MAX_ROUNDS; round++) {
        const entries = await store.outboxEntries()
        if (entries.length === 0) break
        for (const batch of batches(entries)) {
          const who = await expectedTarget(false)
          if (who === null) throw new RemoteError('blocked', 'the local records belong to another user')
          expected = who
          await ensure(who)
          await sendBatch(batch)
        }
      }
    } catch (e) {
      // 送れなかった分（とそのあと）は列に残す
      if (e instanceof RemoteError && e.kind === 'blocked') {
        console.warn('sync: not sending; the session user is not the owner of the local records', e)
        return stopped('blocked')
      }
      if (isPlayerDeleted(e)) {
        // 送る待ちは そのまま（消すかは 呼んだ がわ）。送りなおしても 通らないので 待ち時間も ふやさない
        console.warn('sync: the player was deleted on the server; not sending', e)
        if (expected) ensured.delete(`${expected.userId}/${expected.playerId}`)
        opts.onPlayerDeleted?.()
        return stopped('deleted')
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

  async function pullAndMerge(playerId?: string): Promise<boolean> {
    if (!online()) return false
    // ほかの人（ほかの プレイヤー）の記録が入った端末に、この人のサーバーの記録を混ぜない
    const who = await expectedTarget(true, playerId)
    if (who === null) {
      console.warn('sync: the local records belong to another user; not pulling')
      return false
    }
    // 先に全部読む（途中で失敗したら端末は何も変えない）
    let all: [TableName, unknown[]][]
    try {
      all = await Promise.all(TABLES.map(async (t) => [t, await remote.selectAll(t, callOpts(who))] as [TableName, unknown[]]))
    } catch (e) {
      console.warn('sync: pull failed', e)
      return false
    }
    // 読んでいる間に持ち主・ログインが変わっていたら混ぜない
    if (!sameTarget(await expectedTarget(true, playerId), who)) return false
    for (const [t, rows] of all) await store.mergeRemote(t, rows)
    opts.onPulled?.()
    await flush({ force: true })
    return true
  }

  return { flush, pullAndMerge, pendingCount: () => store.outboxCount(), retryDelay }
}
