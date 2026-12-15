import { SPECIES } from './monster'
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
  /** いろちがい：元のボスの id（戦う相手にはならず、ずかんにだけ のる） */
  variantOf?: string
  /** ずかんの せつめい（子ども向け、ひらがな中心） */
  description?: string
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
  let variantOf: string | undefined
  if (v.variantOf !== undefined) {
    if (kind !== 'boss' || typeof v.variantOf !== 'string' || !v.variantOf) fail(`${where}: variantOf is only for a boss`)
    variantOf = v.variantOf as string
  }
  let description: string | undefined
  if (v.description !== undefined) {
    if (typeof v.description !== 'string' || !v.description) fail(`${where}: description must be a non-empty string`)
    description = v.description as string
  }
  return {
    id: v.id,
    name: v.name,
    kind,
    ...(grade ? { grade } : {}),
    ...(variantOf ? { variantOf } : {}),
    forms,
    ...(description ? { description } : {}),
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
  return { creatures, byId, fallbackEnemy, areas, titleBg }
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

export function enemiesOf(m: ArtManifest, grade: Grade): Creature[] {
  return m.creatures.filter((c) => c.kind === 'enemy' && c.grade === grade && !c.variantOf)
}

/** 戦うボス（いろちがいは返さない） */
export function bossOf(m: ArtManifest, grade: Grade): Creature | null {
  return m.creatures.find((c) => c.kind === 'boss' && c.grade === grade && !c.variantOf) ?? null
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
