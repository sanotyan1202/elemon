import { TABLES, keyOf, mergeRow, normalizeRow, type AnyRow, type ProfileRow, type RowOf, type TableName } from './rows'
import { PLAYER_DELETED_CODE, RemoteError, type PlayerInfo, type Remote, type RemoteCallOptions } from './sync'

/** playerId を わたさない 呼び出し（ログインの ない テスト）の プレイヤー */
export const DEFAULT_PLAYER = 'default-player'

/**
 * テスト用のにせのサーバー（1アカウント分。プレイヤーは なんにんでも）。
 * upsert では supabase/players.sql の merge トリガーと同じく、すでにある行と mergeRow で合わせる。
 * profiles（players 表）の 行が 無ければ、本物と同じく その プレイヤーが できる（消した プレイヤーは できない）
 */
export function createMemoryRemote() {
  /** プレイヤー → 表 → キー → 行 */
  const data = new Map<string, Map<TableName, Map<string, AnyRow>>>()
  const created = new Map<string, number>()
  const deleted = new Set<string>()
  let clock = 0
  const failing = new Map<TableName, RemoteError['kind']>()
  const rejected = new Map<TableName, Set<string>>()

  const tablesOf = (player: string) => {
    let t = data.get(player)
    if (!t) {
      t = new Map(TABLES.map((n) => [n, new Map()]))
      data.set(player, t)
    }
    return t
  }
  const playerOf = (opts?: RemoteCallOptions) => opts?.playerId ?? DEFAULT_PLAYER
  const profileOf = (player: string) => data.get(player)?.get('profiles')?.get('profile') as ProfileRow | undefined
  const ensurePlayer = (player: string) => {
    if (deleted.has(player)) throw new RemoteError('permanent', `player ${player} was deleted`, { code: PLAYER_DELETED_CODE })
    if (!created.has(player)) created.set(player, ++clock)
  }

  const remote = {
    /** upsert の呼び出し記録（成功したものだけ） */
    upserts: [] as { table: TableName; rows: AnyRow[]; playerId: string }[],
    /** selectAll の呼び出し記録 */
    selects: [] as TableName[],
    /** 同意の 記録 */
    consents: [] as { kind: string; policyVersion: string }[],
    /** true の間 selectAll（と listPlayers）は失敗する */
    failSelect: false,
    /** true の間 プレイヤーの 一覧・作る・消す・同意は 失敗する */
    failPlayers: false,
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
    /** その プレイヤーの 行（playerId を はぶくと 全部の プレイヤーの 行） */
    rows<T extends TableName>(table: T, playerId?: string): RowOf[T][] {
      const players = playerId === undefined ? [...data.keys()] : [playerId]
      return players.flatMap((p) => [...((data.get(p)?.get(table) as Map<string, RowOf[T]> | undefined)?.values() ?? [])])
    },
    seed<T extends TableName>(table: T, rows: RowOf[T][], playerId: string = DEFAULT_PLAYER) {
      const t = tablesOf(playerId).get(table)!
      for (const r of rows) t.set(keyOf(table, r), normalizeRow(table, r))
    },
    /** プレイヤーを つくっておく（なまえだけ） */
    seedPlayer(id: string, name: string | null) {
      ensurePlayer(id)
      remote.seed('profiles', [{ ...normalizeRow('profiles', profileOf(id) ?? {}), name, name_at: 0 }], id)
    },
    /** 消した プレイヤー（墓標） */
    deletedPlayers: () => [...deleted],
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
      const player = playerOf(opts)
      // 本物と 同じ: 消した プレイヤーの 行は 外部キーで 通らない
      if (deleted.has(player) && rows.length > 0) throw new RemoteError('permanent', `upsert ${table}: player deleted`, { code: PLAYER_DELETED_CODE })
      if (table === 'profiles' && rows.length > 0) ensurePlayer(player)
      remote.upserts.push({ table, rows: rows.slice(), playerId: player })
      const t = tablesOf(player).get(table) as Map<string, RowOf[T]>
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
      return remote.rows(table, playerOf(opts)).map((r) => ({ ...r, user_id: 'me', player_id: playerOf(opts), updated_at: '2026-01-01T00:00:00Z' }))
    },
    async listPlayers(opts?: RemoteCallOptions): Promise<PlayerInfo[]> {
      if (remote.failSelect || remote.failPlayers) throw new RemoteError('temporary', 'list players failed')
      remote.checkSession('list players', opts)
      return [...created.entries()]
        .sort((a, b) => a[1] - b[1])
        .map(([id, at]) => ({ id, name: profileOf(id)?.name ?? null, createdAt: at }))
    },
    /** ensurePlayer の 呼び出し記録 */
    ensured: [] as string[],
    async ensurePlayer(id: string, opts?: RemoteCallOptions) {
      remote.checkSession('ensure player', opts)
      ensurePlayer(id)
      remote.ensured.push(id)
    },
    async savePlayer(p: { id: string; name: string; nameAt: number }, opts?: RemoteCallOptions) {
      if (remote.failPlayers) throw new RemoteError('temporary', 'save player failed')
      remote.checkSession('save player', opts)
      ensurePlayer(p.id)
      const t = tablesOf(p.id).get('profiles')!
      const cur = profileOf(p.id)
      t.set('profile', mergeRow('profiles', { ...normalizeRow('profiles', cur ?? {}), name: p.name, name_at: p.nameAt }, cur))
    },
    async deletePlayer(id: string, opts?: RemoteCallOptions) {
      if (remote.failPlayers) throw new RemoteError('temporary', 'delete player failed')
      remote.checkSession('delete player', opts)
      created.delete(id)
      data.delete(id)
      deleted.add(id)
    },
    async recordConsent(c: { kind: 'parent'; policyVersion: string }) {
      if (remote.failPlayers) throw new RemoteError('temporary', 'consent failed')
      remote.consents.push({ ...c })
    },
  }
  return remote satisfies Remote
}
