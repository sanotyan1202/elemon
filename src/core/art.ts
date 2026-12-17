import { SPECIES, type Species } from './monster'
import type { Rng } from './random'
import type { Grade } from './types'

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
  /**
   * レアモンスター（ステージで まれに 出る）。exclusiveTo が ある子（最初の3匹ごとの とくべつな子）も、
   * ない子（みんなの レア：どの子を えらんでも 出る）も true。manifest では みんなの レアに "rare": true と かく
   */
  rare?: true
  /** 最初の3匹ごとの とくべつな レアモンスター：その子を えらんだ人の ステージにだけ 出る */
  exclusiveTo?: Species
  /** レアとして 出る学年（rare と いっしょに つかう）。grade は この いちばん小さい学年 */
  rareGrades?: Grade[]
  /** ずかんの せつめい（子ども向け、ひらがな中心） */
  description?: string
  /** Lv.1 の こうげき・たいりょく（なければ 種類ごとの きまった値。baseStatsOf） */
  stats?: Stats
  /**
   * しんかで なにが かわったか（子ども向け、ひらがな中心）。evolveNotes[i] は form i+1 → i+2 の 変化。
   * forms の数 - 1 こ。いろちがいは なければ 元の ボスのを つかう
   */
  evolveNotes?: string[]
  /**
   * しんかした すがたの なまえ。formNames[i] は form i+2 の なまえ（forms の数 - 1 こ）。
   * なければ どの すがたも name。いろちがいは なければ 元の ボスの なまえ ＋ 「・ひかり」など（name の うしろの ぶぶん）
   */
  formNames?: string[]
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
  // 「であった」の 記録は サーバーの creatures 表に `met:<id>` で 入る（storage/db.ts の MET_PREFIX）
  if (v.id.startsWith('met:')) fail(`${where}: id must not start with "met:"`)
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
  if (v.rare !== undefined && v.rare !== true) fail(`${where}: rare must be true when given`)
  if (v.rare === true && (kind !== 'enemy' || variantOf)) fail(`${where}: rare is only for a non-variant enemy`)
  if (v.exclusiveTo !== undefined || v.rare === true) {
    if (v.exclusiveTo !== undefined) {
      if (kind !== 'enemy' || variantOf || !SPECIES.includes(v.exclusiveTo)) {
        fail(`${where}: exclusiveTo must be a starter id, on a non-variant enemy`)
      }
      exclusiveTo = v.exclusiveTo as Species
    }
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
    fail(`${where}: rareGrades needs exclusiveTo or rare`)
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
  let evolveNotes: string[] | undefined
  if (v.evolveNotes !== undefined) {
    const n = v.evolveNotes
    if (
      !Array.isArray(n) ||
      n.length !== forms.length - 1 ||
      !n.every((s) => typeof s === 'string' && s.trim().length > 0)
    ) {
      fail(`${where}: evolveNotes must be ${forms.length - 1} non-empty strings`)
    }
    evolveNotes = (n as string[]).slice()
  }
  let formNames: string[] | undefined
  if (v.formNames !== undefined) {
    const n = v.formNames
    if (
      !Array.isArray(n) ||
      n.length !== forms.length - 1 ||
      !n.every((s) => typeof s === 'string' && s.trim().length > 0)
    ) {
      fail(`${where}: formNames must be ${forms.length - 1} non-empty strings`)
    }
    formNames = (n as string[]).slice()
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
    ...(rareGrades ? { rare: true as const, ...(exclusiveTo ? { exclusiveTo } : {}), rareGrades } : {}),
    forms,
    ...(evolveAt ? { evolveAt } : {}),
    ...(description ? { description } : {}),
    ...(stats ? { stats } : {}),
    ...(evolveNotes ? { evolveNotes } : {}),
    ...(formNames ? { formNames } : {}),
    ...(tint ? { tint } : {}),
  }
}

/** form（1 始まり）に しんかした ときの 変化の ことば。form 1・ことばが ない ときは null */
export function evolveNoteOf(c: Creature, form: number): string | null {
  const f = Math.floor(form)
  if (!(f >= 2)) return null
  return c.evolveNotes?.[f - 2] ?? null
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
    // いろちがいの しんかの ことばは 元の ボスと おなじ
    if (!c.evolveNotes && base!.evolveNotes && base!.evolveNotes.length === c.forms.length - 1) {
      c.evolveNotes = base!.evolveNotes.slice()
    }
    // いろちがいの しんかした なまえは 元の ボスの なまえ ＋ うしろの ぶぶん（「おにのおやぶん・ひかり」なら「・ひかり」）
    if (!c.formNames && base!.formNames && base!.formNames.length === c.forms.length - 1 && c.name.startsWith(base!.name)) {
      const suffix = c.name.slice(base!.name.length)
      c.formNames = base!.formNames.map((n) => n + suffix)
    }
  }
  for (const s of SPECIES) {
    if (byId.get(s)?.kind !== 'starter') fail(`starter "${s}" required`)
    // どの子を えらんでも、ひとつの ワールドで 出る レアは 1しゅるいまで（その子の とくべつな子 か みんなの レア）
    for (const g of [1, 2, 3, 4, 5, 6] as Grade[]) {
      const rares = creatures.filter((c) => c.rareGrades?.includes(g) && (!c.exclusiveTo || c.exclusiveTo === s))
      if (rares.length > 1) fail(`world ${g} has more than one rare for "${s}": ${rares.map((c) => c.id).join(', ')}`)
    }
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
const formIndex = (c: Creature, form: number): number => Math.min(c.forms.length, Math.max(1, Math.floor(form) || 1)) - 1

/** その すがたの なまえ（form 1 と formNames が ない子は name） */
export function nameOf(c: Creature, form: number): string {
  const i = formIndex(c, form)
  return i === 0 ? c.name : (c.formNames?.[i - 1] ?? c.name)
}

/** form は 1 始まり。範囲外は端に丸める。name は その すがたの なまえ */
export function formArt(c: Creature, form: number): ArtEntry {
  return { src: c.forms[formIndex(c, form)], name: nameOf(c, form) }
}

export function creature(m: ArtManifest, id: string): Creature | null {
  return m.byId.get(id) ?? null
}

/** ふつうの敵（いろちがい・レアモンスターは 入らない） */
export function enemiesOf(m: ArtManifest, grade: Grade): Creature[] {
  return m.creatures.filter((c) => c.kind === 'enemy' && c.grade === grade && !c.variantOf && !c.rare)
}

/** 戦うボス（いろちがいは返さない） */
export function bossOf(m: ArtManifest, grade: Grade): Creature | null {
  return m.creatures.find((c) => c.kind === 'boss' && c.grade === grade && !c.variantOf && !c.rare) ?? null
}

/** ステージで ふつうの敵の かわりに レアモンスターが 出る確率 */
export const RARE_CHANCE = 0.05

/**
 * その学年（ワールド）の ステージで 会える レアモンスター（ワールドごとに 1しゅるい）。
 * その子（最初の3匹）の とくべつな子 か、どの子でも 会える みんなの レア。いなければ null。
 * 最初の子が わからない（null）ときは みんなの レアだけ
 */
export function rareEnemyFor(m: ArtManifest, starter: Species | null, grade: Grade): Creature | null {
  return (
    m.creatures.find(
      (c) => c.rare && c.rareGrades?.includes(grade) && (c.exclusiveTo ? c.exclusiveTo === starter : true),
    ) ?? null
  )
}

/**
 * ステージの敵（ボスではない）：その ワールドの レアモンスター（rareEnemyFor）が いれば RARE_CHANCE で それ、
 * それ以外は ふつうの敵。pool（その ステージで 出る敵）が あれば その中から、なければ 学年の敵から（pickEnemy）
 */
export function pickStageEnemy(
  m: ArtManifest,
  grade: Grade,
  starter: Species | null,
  rng: Rng,
  pool: readonly Creature[] = [],
): { creature: Creature | null; rare: boolean } {
  const rare = rareEnemyFor(m, starter, grade)
  if (rare && rng() < RARE_CHANCE) return { creature: rare, rare: true }
  if (pool.length > 0) return { creature: pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))], rare: false }
  return { creature: pickEnemy(m, grade, rng), rare: false }
}

/** ステージの くみ: ワールドの ステージを まえから 2つずつ（さいごが 1つなら 1つだけの くみ） */
export const STAGES_PER_PAIR = 2

/** くみの 数（ステージが 9 なら 5） */
export const pairCountOf = (stageCount: number): number => Math.ceil(Math.max(1, Math.floor(stageCount)) / STAGES_PER_PAIR)

/** その ステージ（0 始まり）の くみ（0 始まり） */
export const pairOfStage = (stageIndex: number): number => Math.floor(Math.max(0, Math.floor(stageIndex)) / STAGES_PER_PAIR)

/** その くみの ステージ（0 始まり。さいごの くみは 1つだけの ことも ある） */
export function stagesOfPair(pairIndex: number, stageCount: number): number[] {
  const first = pairIndex * STAGES_PER_PAIR
  return Array.from({ length: STAGES_PER_PAIR }, (_, i) => first + i).filter((s) => s < stageCount)
}

/**
 * その くみに 出る敵。決まった計算で、データは いらない。
 * 学年の敵（list、対応表の じゅん）を くみに まえから じゅんばんに 分ける。どの くみも 数の ちがいは 1まで
 * （10匹 ÷ 4くみ → 2・3・2・3）。敵が くみの 2倍より 少ないときは、どの くみにも 2匹（1匹しか いなければ 1匹）
 * ずつ、はじめに もどりながら くばる（同じ敵が いくつかの くみに 出る）
 */
export function pairPool<T>(list: readonly T[], pairIndex: number, pairCount: number): T[] {
  const n = list.length
  const p = Math.max(1, Math.floor(pairCount))
  if (n === 0) return []
  const i = Math.min(p - 1, Math.max(0, Math.floor(pairIndex)))
  if (n < 2 * p) {
    const k = Math.min(2, n)
    return Array.from({ length: k }, (_, j) => list[(i * k + j) % n])
  }
  const start = Math.floor((i * n) / p)
  const end = Math.floor(((i + 1) * n) / p)
  return list.slice(start, end)
}

/** その ステージの バトルで 出る ふつうの敵（その ステージの くみの 敵） */
export function stageEnemyPool(m: ArtManifest, grade: Grade, stageIndex: number, stageCount: number): Creature[] {
  return pairPool(enemiesOf(m, grade), pairOfStage(stageIndex), pairCountOf(stageCount))
}

/** その敵が 出る くみ（0 始まり、ちいさい じゅん）。ふつうの敵で なければ 空 */
export function pairsOfEnemy(m: ArtManifest, c: Creature, stageCount: number): number[] {
  if (!c.grade) return []
  const list = enemiesOf(m, c.grade)
  if (!list.some((x) => x.id === c.id)) return []
  const p = pairCountOf(stageCount)
  return Array.from({ length: p }, (_, i) => i).filter((i) => pairPool(list, i, p).some((x) => x.id === c.id))
}

/**
 * ずかんに のせる子（manifest の順）：ぜんぶ。ほかの子の とくべつな レアモンスターも のせる
 * （いまは 会えないので 影。いつか こうかんで）。バトルに 出るのは じぶんの子の レアだけ（rareEnemyFor）
 */
export function zukanCreatures(m: ArtManifest): Creature[] {
  return m.creatures.slice()
}

/**
 * レアモンスター（ワールドの じゅん）。starter を わたすと その子の とくべつな子だけ、null なら みんなの レアだけ。
 * ずかんでは ぜんぶ のせる
 */
export function raresOf(m: ArtManifest, starter: Species | null): Creature[] {
  return m.creatures
    .filter((c) => c.rare && (c.exclusiveTo ?? null) === starter)
    .sort((a, b) => (a.grade ?? 0) - (b.grade ?? 0))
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
