import { SPECIES, type Species } from './monster'
import type { Rng } from './random'
import type { Grade, QuestionType } from './types'

/** src は `art/…` の相対パス（base: './' で動くよう先頭に / を付けない） */
export interface ArtEntry {
  src: string
  name: string
}

export type CreatureKind = 'starter' | 'enemy' | 'boss'

export interface Creature {
  id: string
  name: string
  kind: CreatureKind
  grade?: Grade
  /** 各段階の絵の src（art/…）。starter は3つ、enemy / boss は1〜3つ（種類ごとに決まる）。この数がその子の段階の数 */
  forms: string[]
  /** しんかする レベル（forms の数 - 1 こ、2〜99 で だんだん 大きく）。なければ growth.ts の DEFAULT_EVOLVE_AT */
  evolveAt?: number[]
  /** いろちがい：元のボスの id（戦う相手にはならず、ずかんにだけ のる） */
  variantOf?: string
  /** 最初の3匹ごとの とくべつな レアモンスター：その子を えらんだ人の ステージにだけ 出る */
  exclusiveTo?: Species
  /** レアとして 出る学年（exclusiveTo と いっしょに つかう）。grade は この いちばん小さい学年 */
  rareGrades?: Grade[]
  /** ずかんの せつめい（子ども向け、ひらがな中心） */
  description?: string
  /** Lv.1 の こうげき・たいりょく（なければ 種類ごとの きまった値。baseStatsOf） */
  stats?: Stats
  /** いろちがいの 影の いろ（'#rrggbb'）。ビルドで form 1 の 絵から きめて 配る manifest に 入る（なければ きまった いろ） */
  tint?: string
}

/** こうげき（atk）と たいりょく（hp） */
export interface Stats {
  atk: number
  hp: number
}

/** stats の ない子の Lv.1 の 値（ふつうの子・ボス） */
export const DEFAULT_STATS: Stats = { atk: 10, hp: 100 }
export const DEFAULT_BOSS_STATS: Stats = { atk: 12, hp: 130 }

/** その子の Lv.1 の こうげき・たいりょく。null（代わりの絵の敵）は ふつうの値 */
export function baseStatsOf(c: Creature | null): Stats {
  if (c?.stats) return c.stats
  return c?.kind === 'boss' ? DEFAULT_BOSS_STATS : DEFAULT_STATS
}

/** 学年ごとの エリア（ワールドマップの背景と 戦闘の背景）。src は `art/…` */
export interface Area {
  name: string
  mapBg: string
  battleBg: string
}

export interface ArtManifest {
  creatures: Creature[]
  byId: Map<string, Creature>
  fallbackEnemy: ArtEntry
  /** 背景がある学年だけ（ない学年は 背景なしで 表示する） */
  areas: Partial<Record<Grade, Area>>
  /** タイトル画面の背景（なければ null） */
  titleBg: string | null
}

const STARTER_FORMS = 3
const MAX_FORMS = 3
const ART_DIR = 'art/'

const fail = (msg: string): never => {
  throw new Error(`Invalid art manifest: ${msg}`)
}

function parseFile(file: unknown, where: string): string {
  if (typeof file !== 'string' || !file || file.startsWith('/')) return fail(`${where}: file must be a relative path`)
  return ART_DIR + file
}

function parseEntry(v: any, where: string): ArtEntry {
  if (!v || typeof v !== 'object') return fail(`${where}: not an object`)
  if (typeof v.name !== 'string' || !v.name) fail(`${where}: name required`)
  return { src: parseFile(v.file, where), name: v.name }
}

function parseCreature(v: any, i: number): Creature {
  const where = `creatures[${i}]`
  if (!v || typeof v !== 'object') return fail(`${where}: not an object`)
  if (typeof v.id !== 'string' || !v.id) fail(`${where}: id required`)
  if (typeof v.name !== 'string' || !v.name) fail(`${where}: name required`)
  if (v.kind !== 'starter' && v.kind !== 'enemy' && v.kind !== 'boss') fail(`${where}: bad kind`)
  const kind = v.kind as CreatureKind
  let grade: Grade | undefined
  if (kind !== 'starter') {
    if (!Number.isInteger(v.grade) || v.grade < 1 || v.grade > 6) fail(`${where}: grade required for ${kind}`)
    grade = v.grade as Grade
  }
  if (!Array.isArray(v.forms)) fail(`${where}: forms must be an array`)
  if (kind === 'starter') {
    if (v.forms.length !== STARTER_FORMS) fail(`${where}: needs ${STARTER_FORMS} forms`)
  } else if (v.forms.length < 1 || v.forms.length > MAX_FORMS) {
    fail(`${where}: needs 1 to ${MAX_FORMS} forms`)
  }
  const forms = (v.forms as unknown[]).map((f, j) => parseFile(f, `${where}.forms[${j}]`))
  let evolveAt: number[] | undefined
  if (v.evolveAt !== undefined) {
    const e = v.evolveAt
    if (
      !Array.isArray(e) ||
      e.length !== forms.length - 1 ||
      !e.every((n, j) => Number.isInteger(n) && n >= 2 && n <= 99 && (j === 0 || n > e[j - 1]))
    ) {
      fail(`${where}: evolveAt must be ${forms.length - 1} increasing levels 2-99`)
    }
    evolveAt = (e as number[]).slice()
  }
  let variantOf: string | undefined
  if (v.variantOf !== undefined) {
    if (kind !== 'boss' || typeof v.variantOf !== 'string' || !v.variantOf) fail(`${where}: variantOf is only for a boss`)
    variantOf = v.variantOf as string
  }
  let exclusiveTo: Species | undefined
  let rareGrades: Grade[] | undefined
  if (v.exclusiveTo !== undefined) {
    if (kind !== 'enemy' || variantOf || !SPECIES.includes(v.exclusiveTo)) {
      fail(`${where}: exclusiveTo must be a starter id, on a non-variant enemy`)
    }
    exclusiveTo = v.exclusiveTo as Species
    const rg = v.rareGrades
    if (
      !Array.isArray(rg) ||
      rg.length === 0 ||
      !rg.every((g) => Number.isInteger(g) && g >= 1 && g <= 6) ||
      new Set(rg).size !== rg.length
    ) {
      fail(`${where}: rareGrades must be distinct grades 1-6`)
    }
    rareGrades = (rg as Grade[]).slice()
    if (grade !== Math.min(...rareGrades)) fail(`${where}: grade must be the lowest of rareGrades`)
  } else if (v.rareGrades !== undefined) {
    fail(`${where}: rareGrades needs exclusiveTo`)
  }
  let description: string | undefined
  if (v.description !== undefined) {
    if (typeof v.description !== 'string' || !v.description) fail(`${where}: description must be a non-empty string`)
    description = v.description as string
  }
  let stats: Stats | undefined
  if (v.stats !== undefined) {
    const s = v.stats
    const ok = (n: unknown) => Number.isInteger(n) && (n as number) > 0
    if (!s || typeof s !== 'object' || !ok(s.atk) || !ok(s.hp)) fail(`${where}: stats must be { atk, hp } positive integers`)
    stats = { atk: s.atk, hp: s.hp }
  }
  let tint: string | undefined
  if (v.tint !== undefined) {
    if (typeof v.tint !== 'string' || !/^#[0-9a-f]{6}$/i.test(v.tint)) fail(`${where}: tint must be #rrggbb`)
    tint = v.tint as string
  }
  return {
    id: v.id,
    name: v.name,
    kind,
    ...(grade ? { grade } : {}),
    ...(variantOf ? { variantOf } : {}),
    ...(exclusiveTo ? { exclusiveTo, rareGrades } : {}),
    forms,
    ...(evolveAt ? { evolveAt } : {}),
    ...(description ? { description } : {}),
    ...(stats ? { stats } : {}),
    ...(tint ? { tint } : {}),
  }
}

export function parseArtManifest(json: unknown): ArtManifest {
  const v = json as any
  if (!v || typeof v !== 'object') return fail('not an object')
  if (!Array.isArray(v.creatures)) return fail('creatures required')
  const creatures: Creature[] = v.creatures.map(parseCreature)
  const byId = new Map<string, Creature>()
  for (const c of creatures) {
    if (byId.has(c.id)) fail(`duplicate id "${c.id}"`)
    byId.set(c.id, c)
  }
  for (const c of creatures) {
    if (!c.variantOf) continue
    const base = byId.get(c.variantOf)
    if (!base || base.kind !== 'boss' || base.variantOf) fail(`"${c.id}": variantOf must be an existing non-variant boss`)
    if (base!.grade !== c.grade) fail(`"${c.id}": variant grade must match "${c.variantOf}"`)
  }
  for (const s of SPECIES) {
    if (byId.get(s)?.kind !== 'starter') fail(`starter "${s}" required`)
  }
  const fallbackEnemy = parseEntry(v.fallbackEnemy, 'fallbackEnemy')
  const areas = parseAreas(v.areas)
  const titleBg = v.titleBg === undefined ? null : parseFile(v.titleBg, 'titleBg')
  const ver = versioner(v.versions)
  for (const c of creatures) c.forms = c.forms.map(ver)
  for (const a of Object.values(areas)) {
    a.mapBg = ver(a.mapBg)
    a.battleBg = ver(a.battleBg)
  }
  return { creatures, byId, fallbackEnemy: { ...fallbackEnemy, src: ver(fallbackEnemy.src) }, areas, titleBg: titleBg && ver(titleBg) }
}

/**
 * versions（ビルドで 入る。絵の file → 中身の ハッシュ）が あれば src に ?v=<hash> を つける。
 * おなじ なまえで 絵を さしかえても URL が かわるので、キャッシュの ふるい 絵が 出ない
 */
function versioner(versions: unknown): (src: string) => string {
  if (versions === undefined) return (src) => src
  if (!versions || typeof versions !== 'object' || Array.isArray(versions)) return fail('versions: not an object')
  const map = versions as Record<string, unknown>
  return (src) => {
    const h = map[src.slice(ART_DIR.length)]
    return typeof h === 'string' && /^[0-9a-f]+$/.test(h) ? `${src}?v=${h}` : src
  }
}

function parseAreas(v: any): Partial<Record<Grade, Area>> {
  const areas: Partial<Record<Grade, Area>> = {}
  if (v === undefined) return areas
  if (!v || typeof v !== 'object' || Array.isArray(v)) return fail('areas: not an object')
  for (const [key, a] of Object.entries<any>(v)) {
    const where = `areas.${key}`
    if (!/^[1-6]$/.test(key)) fail(`${where}: key must be a grade 1-6`)
    if (!a || typeof a !== 'object') fail(`${where}: not an object`)
    if (typeof a.name !== 'string' || !a.name) fail(`${where}: name required`)
    areas[Number(key) as Grade] = {
      name: a.name,
      mapBg: parseFile(a.mapBg, `${where}.mapBg`),
      battleBg: parseFile(a.battleBg, `${where}.battleBg`),
    }
  }
  return areas
}

/** その学年の エリア。なければ null */
export function areaOf(m: ArtManifest, grade: Grade): Area | null {
  return m.areas[grade] ?? null
}

export async function loadArtManifest(): Promise<ArtManifest> {
  const res = await fetch(`${ART_DIR}art-manifest.json`)
  if (!res.ok) throw new Error(`Failed to load art manifest: ${res.status}`)
  return parseArtManifest(await res.json())
}

/** form は 1 始まり。範囲外は端に丸める */
export function formArt(c: Creature, form: number): ArtEntry {
  const i = Math.min(c.forms.length, Math.max(1, Math.floor(form) || 1)) - 1
  return { src: c.forms[i], name: c.name }
}

export function creature(m: ArtManifest, id: string): Creature | null {
  return m.byId.get(id) ?? null
}

/** ふつうの敵（いろちがい・とくべつな レアモンスターは 入らない） */
export function enemiesOf(m: ArtManifest, grade: Grade): Creature[] {
  return m.creatures.filter((c) => c.kind === 'enemy' && c.grade === grade && !c.variantOf && !c.exclusiveTo)
}

/** 戦うボス（いろちがいは返さない） */
export function bossOf(m: ArtManifest, grade: Grade): Creature | null {
  return m.creatures.find((c) => c.kind === 'boss' && c.grade === grade && !c.variantOf && !c.exclusiveTo) ?? null
}

/** ステージで ふつうの敵の かわりに レアモンスターが 出る確率 */
export const RARE_CHANCE = 0.05

/** その子（最初の3匹）を えらんだ人だけが その学年で 会える レアモンスター。いなければ null */
export function rareEnemyFor(m: ArtManifest, starter: Species, grade: Grade): Creature | null {
  return m.creatures.find((c) => c.exclusiveTo === starter && c.rareGrades?.includes(grade)) ?? null
}

/**
 * ステージの敵（ボスではない）：RARE_CHANCE で レアモンスター（いれば）、それ以外は ふつうの敵。
 * pool（そのバトルで 出る敵）が あれば その中から、なければ 学年の敵から（pickEnemy）
 */
export function pickStageEnemy(
  m: ArtManifest,
  grade: Grade,
  starter: Species,
  rng: Rng,
  pool: Creature[] = [],
): { creature: Creature | null; rare: boolean } {
  const rare = rareEnemyFor(m, starter, grade)
  if (rare && rng() < RARE_CHANCE) return { creature: rare, rare: true }
  if (pool.length > 0) return { creature: pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))], rare: false }
  return { creature: pickEnemy(m, grade, rng), rare: false }
}

/**
 * バトル（ステージ × よみ／かき）ごとに 出る敵（2〜3 種類）。決まった計算で、データは いらない。
 * バトルを 道の順（ステージ1よみ・ステージ1かき・ステージ2よみ…）に ならべ、学年の敵を じゅんに
 * 2〜3 匹ずつ くばる（さいごまで くると はじめに もどる）。くばる数の合計を 敵の数の 倍数にして、
 * どの敵も 同じ回数ずつ 出るようにする。3匹の バトルは 道の なかに ちらす。
 * となりの バトル（同じステージの よみと かき）は 重ならない（敵が 6匹以上なら）。
 */
export function battlePool<T>(list: readonly T[], stageIndex: number, stageCount: number, type: QuestionType): T[] {
  const n = list.length
  if (n === 0) return []
  const battles = Math.max(1, stageCount) * 2
  const b = Math.min(battles - 1, Math.max(0, Math.floor(stageIndex) * 2 + (type === 'write' ? 1 : 0)))
  const kMin = Math.min(2, n)
  const kMax = Math.min(3, n)
  // くばる数の合計: battles×kMin 〜 battles×kMax の中で いちばん大きい n の倍数（なければ battles×kMax）
  const top = battles * kMax
  const total = top - (top % n) >= battles * kMin ? top - (top % n) : top
  const extra = total - battles * kMin
  const before = (i: number) => Math.floor((i * extra) / battles)
  const start = b * kMin + before(b)
  const k = kMin + before(b + 1) - before(b)
  return Array.from({ length: k }, (_, i) => list[(start + i) % n])
}

/** そのステージの バトルで 出る ふつうの敵 */
export function stageEnemyPool(m: ArtManifest, grade: Grade, stageIndex: number, stageCount: number, type: QuestionType): Creature[] {
  return battlePool(enemiesOf(m, grade), stageIndex, stageCount, type)
}

/** よみと かきが まざった ステージの バトルで 出る敵: よみ用・かき用を あわせたもの（重なりなし、よみ用が 先） */
export function stageMixedEnemyPool(m: ArtManifest, grade: Grade, stageIndex: number, stageCount: number): Creature[] {
  const all = [
    ...stageEnemyPool(m, grade, stageIndex, stageCount, 'read'),
    ...stageEnemyPool(m, grade, stageIndex, stageCount, 'write'),
  ]
  return all.filter((c, i) => all.findIndex((x) => x.id === c.id) === i)
}

/**
 * ずかんに のせる子（manifest の順）：ぜんぶ。ほかの子の とくべつな レアモンスターも のせる
 * （いまは 会えないので 影。いつか こうかんで）。バトルに 出るのは じぶんの子の レアだけ（rareEnemyFor）
 */
export function zukanCreatures(m: ArtManifest): Creature[] {
  return m.creatures.slice()
}

/** その子（最初の3匹）の とくべつな レアモンスター（manifest の順）。ずかんでは 3匹ぶん ぜんぶ のせる */
export function raresOf(m: ArtManifest, starter: Species): Creature[] {
  return m.creatures.filter((c) => c.exclusiveTo === starter)
}

/** そのボスの いろちがい（manifest の順） */
export function variantsOf(m: ArtManifest, id: string): Creature[] {
  return m.creatures.filter((c) => c.variantOf === id)
}

/** その学年の敵からランダムに1匹。いなければ null */
export function pickEnemy(m: ArtManifest, grade: Grade, rng: Rng): Creature | null {
  const list = enemiesOf(m, grade)
  if (list.length === 0) return null
  return list[Math.min(list.length - 1, Math.floor(rng() * list.length))]
}
