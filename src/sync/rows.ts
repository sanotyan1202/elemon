import type { Species } from '../core/monster'
import type { Grade, QuestionType } from '../core/types'
import type { QuestionStat } from '../core/weakness'
import type { CreatureRecord, MetRecord, SoundSettings, StageProgress, TestRecord } from '../storage/db'

/**
 * 同期する表（端末の 送る待ちで 使う 名前）。user_id・player_id・updated_at・created_at はサーバー側で付く。
 * サーバーの 表の 名前は SERVER_TABLES（プレイヤーごとの 表）。名前を 変えると 端末に 残った 送る待ちが 読めなくなるので 変えない
 */
export const TABLES = ['profiles', 'creatures', 'stage_progress', 'question_stats', 'test_records'] as const
export type TableName = (typeof TABLES)[number]

/**
 * サーバーの プレイヤーごとの 表（supabase/players.sql）。profiles は players（プレイヤー1人1行）。
 * 古い 表（profiles・creatures…。古い アプリが 使う）は 新しい アプリでは 読み書き しない
 */
export const SERVER_TABLES: Record<TableName, string> = {
  profiles: 'players',
  creatures: 'player_creatures',
  stage_progress: 'player_stage_progress',
  question_stats: 'player_question_stats',
  test_records: 'player_test_records',
}

export interface ProfileRow {
  /** プレイヤーの なまえ（ニックネーム）。古い 送る待ちの 行には ない（null） */
  name: string | null
  /** なまえを 変えた 日時（ms）。0 / null は 日時なし */
  name_at: number | null
  starter: string | null
  /** 最初の1匹を決めた日時（ms） */
  starter_at: number | null
  companion: string | null
  companion_at: number | null
  sound: SoundSettings | null
  sound_at: number | null
}

export interface CreatureRow {
  id: string
  exp: number
  count: number
  first_caught_at: number | null
}

export interface StageRow {
  id: string
  best_read: number
  best_write: number
  best_practice: number
  boss_best: number
  cleared_at: number | null
}

export interface StatRow {
  id: string
  char: string
  type: QuestionType
  wrong: number
  right: number
  weakness: number
  last_correct: boolean | null
  last_at: number | null
}

export interface TestRow {
  /** 端末で作る一意の id（TestRecord.uid） */
  id: string
  at: number
  grade: Grade
  type: QuestionType
  kind: TestRecord['kind'] | null
  stage_id: string | null
  score: number
  max: number
  items: TestRecord['items']
}

export interface RowOf {
  profiles: ProfileRow
  creatures: CreatureRow
  stage_progress: StageRow
  question_stats: StatRow
  test_records: TestRow
}
export type AnyRow = RowOf[TableName]

/** 同期する列（user_id などサーバーだけの列は含めない） */
export const COLUMNS: { [T in TableName]: readonly (keyof RowOf[T])[] } = {
  profiles: ['name', 'name_at', 'starter', 'starter_at', 'companion', 'companion_at', 'sound', 'sound_at'],
  creatures: ['id', 'exp', 'count', 'first_caught_at'],
  stage_progress: ['id', 'best_read', 'best_write', 'best_practice', 'boss_best', 'cleared_at'],
  question_stats: ['id', 'char', 'type', 'wrong', 'right', 'weakness', 'last_correct', 'last_at'],
  test_records: ['id', 'at', 'grade', 'type', 'kind', 'stage_id', 'score', 'max', 'items'],
}

/** profiles は1人1行なので、端末では固定のキーで扱う */
export const PROFILE_KEY = 'profile'

export function keyOf<T extends TableName>(table: T, row: RowOf[T]): string {
  return table === 'profiles' ? PROFILE_KEY : (row as { id: string }).id
}

/** サーバーから来た行から、同期する列だけを取り出す（無い列は null） */
export function normalizeRow<T extends TableName>(table: T, row: unknown): RowOf[T] {
  const src = row as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const c of COLUMNS[table] as readonly string[]) out[c] = src[c] === undefined ? null : src[c]
  return out as unknown as RowOf[T]
}

// ---- 端末の型 ⇄ サーバーの行 ----

/** 端末の profile 表（'monster' / 'companion' / 'sound' の行）をまとめたもの */
export interface LocalProfile {
  name?: { name: string; updatedAt: number }
  monster?: { species: Species; chosenAt: number }
  companion?: { id: string; updatedAt: number }
  sound?: SoundSettings & { updatedAt: number }
}

export function profileToRow(p: LocalProfile): ProfileRow {
  const { updatedAt: soundAt, ...sound } = p.sound ?? { updatedAt: null }
  return {
    name: p.name?.name ?? null,
    name_at: p.name ? p.name.updatedAt : null,
    starter: p.monster?.species ?? null,
    starter_at: p.monster ? p.monster.chosenAt : null,
    companion: p.companion?.id ?? null,
    companion_at: p.companion ? p.companion.updatedAt : null,
    sound: p.sound ? (sound as SoundSettings) : null,
    sound_at: p.sound ? soundAt : null,
  }
}

export function profileFromRow(row: ProfileRow): LocalProfile {
  const out: LocalProfile = {}
  if (row.name !== null && row.name !== undefined) out.name = { name: row.name, updatedAt: row.name_at ?? 0 }
  if (row.starter !== null) out.monster = { species: row.starter as Species, chosenAt: row.starter_at ?? 0 }
  if (row.companion !== null) out.companion = { id: row.companion, updatedAt: row.companion_at ?? 0 }
  if (row.sound !== null) out.sound = { ...row.sound, updatedAt: row.sound_at ?? 0 }
  return out
}

export const creatureToRow = (c: CreatureRecord): CreatureRow => ({
  id: c.id,
  exp: c.exp,
  count: c.count,
  first_caught_at: c.firstCaughtAt,
})

export const creatureFromRow = (r: CreatureRow): CreatureRecord => ({
  id: r.id,
  exp: r.exp,
  count: r.count,
  firstCaughtAt: r.first_caught_at ?? 0,
})

/**
 * 「であった」（バトルで 敵として 出た）の 記録は、サーバーの 表を かえずに creatures 表に 入れる:
 * id が `met:<その子の id>`、exp・count は 0、first_caught_at が はじめて であった 日時（ms）。
 * 合わせ方は ふつうの creatures 行と おなじ（count・exp は 0 の まま、日時は 早いほう）なので、
 * どの 端末で であっても のこる（合わせると「どちらかで であった」）。
 * 古い アプリは この id の 子を 対応表で 見つけられないので、なかまとしては 出さない
 */
export const MET_PREFIX = 'met:'

export const isMetRowId = (id: string): boolean => id.startsWith(MET_PREFIX)

export const metToRow = (m: MetRecord): CreatureRow => ({ id: MET_PREFIX + m.id, exp: 0, count: 0, first_caught_at: m.at })

export const metFromRow = (r: CreatureRow): MetRecord => ({ id: r.id.slice(MET_PREFIX.length), at: r.first_caught_at ?? 0 })

export const stageToRow =(s: StageProgress): StageRow => ({
  id: s.id,
  best_read: s.bestRead,
  best_write: s.bestWrite,
  best_practice: s.bestPractice,
  boss_best: s.bossBest,
  cleared_at: s.clearedAt,
})

export const stageFromRow = (r: StageRow): StageProgress => ({
  id: r.id,
  bestRead: r.best_read,
  bestWrite: r.best_write,
  bestPractice: r.best_practice,
  bossBest: r.boss_best,
  clearedAt: r.cleared_at,
})

export const statToRow = (q: QuestionStat): StatRow => ({
  id: q.id,
  char: q.char,
  type: q.type,
  wrong: q.wrong,
  right: q.right,
  weakness: q.weakness,
  last_correct: q.lastCorrect,
  last_at: q.lastAt,
})

export const statFromRow = (r: StatRow): QuestionStat => ({
  id: r.id,
  char: r.char,
  type: r.type,
  wrong: r.wrong,
  right: r.right,
  weakness: r.weakness,
  lastCorrect: r.last_correct,
  lastAt: r.last_at,
})

export function testToRow(r: TestRecord): TestRow {
  if (!r.uid) throw new Error('TestRecord has no uid')
  return {
    id: r.uid,
    at: r.at,
    grade: r.grade,
    type: r.type,
    kind: r.kind ?? null,
    stage_id: r.stageId ?? null,
    score: r.score,
    max: r.max,
    items: r.items,
  }
}

export function testFromRow(r: TestRow): TestRecord {
  const out: TestRecord = { uid: r.id, at: r.at, grade: r.grade, type: r.type, score: r.score, max: r.max, items: r.items }
  if (r.stage_id !== null) out.stageId = r.stage_id
  if (r.kind !== null && r.kind !== undefined) out.kind = r.kind
  return out
}

// ---- 合わせ方 ----

/** 早いほう（null でないほう） */
const earliest = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.min(a, b))

/** b が a より新しければ true（null は一番古い） */
const newer = (b: number | null, a: number | null) => (b ?? -Infinity) > (a ?? -Infinity)

/** どちらも更新日時がない（0 か null） */
const bothUnknown = (a: number | null, b: number | null) => !a && !b

function mergeProfile(l: ProfileRow, r: ProfileRow): ProfileRow {
  // starter: 先に決まっていたほう（決まっていない側は負け。同時なら端末）
  const takeRemoteStarter =
    r.starter !== null && (l.starter === null || (r.starter_at ?? Infinity) < (l.starter_at ?? Infinity))
  // companion・sound: 更新日時が新しいほう（同じなら端末。ただし両方とも日時なし＝古い行ならサーバー）
  const takeRemoteCompanion =
    r.companion !== null && (l.companion === null || newer(r.companion_at, l.companion_at) || bothUnknown(r.companion_at, l.companion_at))
  const takeRemoteSound = r.sound !== null && (l.sound === null || newer(r.sound_at, l.sound_at) || bothUnknown(r.sound_at, l.sound_at))
  // name: companion と 同じ（新しいほう。両方 日時なしなら サーバー）
  const takeRemoteName = r.name !== null && (l.name === null || newer(r.name_at, l.name_at) || bothUnknown(r.name_at, l.name_at))
  return {
    name: takeRemoteName ? r.name : l.name,
    name_at: takeRemoteName ? r.name_at : l.name_at,
    starter: takeRemoteStarter ? r.starter : l.starter,
    starter_at: takeRemoteStarter ? r.starter_at : l.starter_at,
    companion: takeRemoteCompanion ? r.companion : l.companion,
    companion_at: takeRemoteCompanion ? r.companion_at : l.companion_at,
    sound: takeRemoteSound ? r.sound : l.sound,
    sound_at: takeRemoteSound ? r.sound_at : l.sound_at,
  }
}

const mergeCreature = (l: CreatureRow, r: CreatureRow): CreatureRow => ({
  id: l.id,
  exp: Math.max(l.exp, r.exp),
  count: Math.max(l.count, r.count),
  first_caught_at: earliest(l.first_caught_at, r.first_caught_at),
})

const mergeStage = (l: StageRow, r: StageRow): StageRow => ({
  id: l.id,
  best_read: Math.max(l.best_read, r.best_read),
  best_write: Math.max(l.best_write, r.best_write),
  best_practice: Math.max(l.best_practice, r.best_practice),
  boss_best: Math.max(l.boss_best, r.boss_best),
  cleared_at: earliest(l.cleared_at, r.cleared_at),
})

function mergeStat(l: StatRow, r: StatRow): StatRow {
  const latest = newer(r.last_at, l.last_at) ? r : l
  return {
    ...l,
    wrong: Math.max(l.wrong, r.wrong),
    right: Math.max(l.right, r.right),
    weakness: latest.weakness,
    last_correct: latest.last_correct,
    last_at: latest.last_at,
  }
}

/**
 * 端末の行とサーバーの行を合わせる（どちらかが無ければもう片方）。
 * 数値の記録は大きいほう、cleared_at・first_caught_at は早いほう、苦手度は last_at が新しいほう、
 * テストの記録はそのまま、profile は starter が先・companion と sound は新しいほう。
 */
export function mergeRow<T extends TableName>(table: T, local: RowOf[T] | undefined, remote: RowOf[T] | undefined): RowOf[T] {
  const l = local === undefined ? undefined : normalizeRow(table, local)
  const r = remote === undefined ? undefined : normalizeRow(table, remote)
  if (!l && !r) throw new Error(`mergeRow(${table}): both rows are missing`)
  if (!l) return r as RowOf[T]
  if (!r) return l
  const merged: AnyRow =
    table === 'profiles'
      ? mergeProfile(l as ProfileRow, r as ProfileRow)
      : table === 'creatures'
        ? mergeCreature(l as CreatureRow, r as CreatureRow)
        : table === 'stage_progress'
          ? mergeStage(l as StageRow, r as StageRow)
          : table === 'question_stats'
            ? mergeStat(l as StatRow, r as StatRow)
            : l
  return merged as RowOf[T]
}

/** 行の中身が同じか（キーの順は問わない。null と undefined は区別する） */
export function rowsEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const ka = Object.keys(a)
  const kb = Object.keys(b)
  if (ka.length !== kb.length) return false
  const bo = b as Record<string, unknown>
  return ka.every((k) => Object.prototype.hasOwnProperty.call(bo, k) && rowsEqual((a as Record<string, unknown>)[k], bo[k]))
}
