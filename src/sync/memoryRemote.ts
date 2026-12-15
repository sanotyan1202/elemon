import { TABLES, keyOf, mergeRow, normalizeRow, type AnyRow, type RowOf, type TableName } from './rows'
import type { Remote } from './sync'

/**
 * テスト用のにせのサーバー（1人分）。
 * upsert では supabase/schema.sql の merge_* トリガーと同じく、すでにある行と mergeRow で合わせる。
 */
export function createMemoryRemote() {
  const tables = new Map<TableName, Map<string, AnyRow>>(TABLES.map((t) => [t, new Map()]))
  const failing = new Set<TableName>()
  const remote = {
    /** upsert の呼び出し記録 */
    upserts: [] as { table: TableName; rows: AnyRow[] }[],
    /** selectAll の呼び出し記録 */
    selects: [] as TableName[],
    /** true の間 selectAll は失敗する */
    failSelect: false,
    /** upsert の中（保存したあと）で呼ばれる。送っている間の変化を試すため */
    onUpsert: undefined as (() => Promise<void>) | undefined,
    /** 次の1回だけ、この表への upsert を失敗させる */
    failNext(table: TableName) {
      failing.add(table)
    },
    rows<T extends TableName>(table: T): RowOf[T][] {
      return [...(tables.get(table) as Map<string, RowOf[T]>).values()]
    },
    seed<T extends TableName>(table: T, rows: RowOf[T][]) {
      for (const r of rows) tables.get(table)!.set(keyOf(table, r), normalizeRow(table, r))
    },
    async upsert<T extends TableName>(table: T, rows: RowOf[T][]) {
      if (failing.delete(table)) throw new Error(`upsert ${table} failed`)
      remote.upserts.push({ table, rows: rows.slice() })
      const t = tables.get(table) as Map<string, RowOf[T]>
      for (const row of rows) {
        const key = keyOf(table, row)
        t.set(key, mergeRow(table, row, t.get(key)))
      }
      await remote.onUpsert?.()
    },
    async selectAll<T extends TableName>(table: T): Promise<unknown[]> {
      if (remote.failSelect) throw new Error(`select ${table} failed`)
      remote.selects.push(table)
      return remote.rows(table).map((r) => ({ ...r, user_id: 'me', updated_at: '2026-01-01T00:00:00Z' }))
    },
  }
  return remote satisfies Remote
}
