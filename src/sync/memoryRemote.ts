import { TABLES, keyOf, mergeRow, normalizeRow, type AnyRow, type RowOf, type TableName } from './rows'
import { RemoteError, type Remote, type RemoteCallOptions } from './sync'

/**
 * テスト用のにせのサーバー（1人分）。
 * upsert では supabase/schema.sql の merge_* トリガーと同じく、すでにある行と mergeRow で合わせる。
 */
export function createMemoryRemote() {
  const tables = new Map<TableName, Map<string, AnyRow>>(TABLES.map((t) => [t, new Map()]))
  const failing = new Map<TableName, RemoteError['kind']>()
  const rejected = new Map<TableName, Set<string>>()
  const remote = {
    /** upsert の呼び出し記録（成功したものだけ） */
    upserts: [] as { table: TableName; rows: AnyRow[] }[],
    /** selectAll の呼び出し記録 */
    selects: [] as TableName[],
    /** true の間 selectAll は失敗する */
    failSelect: false,
    /** upsert の中（保存したあと）で呼ばれる。送っている間の変化を試すため */
    onUpsert: undefined as (() => Promise<void>) | undefined,
    /** upsert のはじめ（保存する前）に呼ばれる。投げればその upsert は失敗 */
    onBeforeUpsert: undefined as (() => void | Promise<void>) | undefined,
    /** 次の1回だけ、この表への upsert を失敗させる（既定は一時的な失敗） */
    failNext(table: TableName, kind: RemoteError['kind'] = 'temporary') {
      failing.set(table, kind)
    },
    /** この行をふくむ upsert はいつも「なおせない失敗」（制約違反など。まとめて送った分は全部失敗する） */
    reject(table: TableName, key: string) {
      if (!rejected.has(table)) rejected.set(table, new Set())
      rejected.get(table)!.add(key)
    },
    rows<T extends TableName>(table: T): RowOf[T][] {
      return [...(tables.get(table) as Map<string, RowOf[T]>).values()]
    },
    seed<T extends TableName>(table: T, rows: RowOf[T][]) {
      for (const r of rows) tables.get(table)!.set(keyOf(table, r), normalizeRow(table, r))
    },
    /** いまのセッションの人（null なら確かめない）。expectedUserId とちがえば、本物と同じく blocked で止める */
    sessionUserId: null as string | null,
    checkSession(what: string, opts?: RemoteCallOptions) {
      if (opts?.expectedUserId !== undefined && remote.sessionUserId !== null && opts.expectedUserId !== remote.sessionUserId)
        throw new RemoteError('blocked', `${what}: the session user is not the expected user`)
    },
    async upsert<T extends TableName>(table: T, rows: RowOf[T][], opts?: RemoteCallOptions) {
      await remote.onBeforeUpsert?.()
      remote.checkSession(`upsert ${table}`, opts)
      const kind = failing.get(table)
      if (kind) {
        failing.delete(table)
        throw new RemoteError(kind, `upsert ${table} failed`)
      }
      const bad = rejected.get(table)
      if (bad && rows.some((r) => bad.has(keyOf(table, r)))) throw new RemoteError('permanent', `upsert ${table}: check violation`)
      remote.upserts.push({ table, rows: rows.slice() })
      const t = tables.get(table) as Map<string, RowOf[T]>
      for (const row of rows) {
        const key = keyOf(table, row)
        t.set(key, mergeRow(table, row, t.get(key)))
      }
      await remote.onUpsert?.()
    },
    async selectAll<T extends TableName>(table: T, opts?: RemoteCallOptions): Promise<unknown[]> {
      if (remote.failSelect) throw new Error(`select ${table} failed`)
      remote.checkSession(`select ${table}`, opts)
      remote.selects.push(table)
      return remote.rows(table).map((r) => ({ ...r, user_id: 'me', updated_at: '2026-01-01T00:00:00Z' }))
    },
  }
  return remote satisfies Remote
}
