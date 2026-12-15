import { SPECIES, type Species } from './monster'
import type { Rng } from './random'
import type { Grade } from './types'

/** src は `art/…` の相対パス（base: './' で動くよう先頭に / を付けない） */
export interface ArtEntry {
  src: string
  name: string
}

export interface ArtManifest {
  monsters: Record<Species, ArtEntry[]>
  enemies: Partial<Record<Grade, ArtEntry[]>>
  /** 学年ごとのボス（ない学年は fallbackEnemy） */
  bosses: Partial<Record<Grade, ArtEntry>>
  fallbackEnemy: ArtEntry
}

const STAGES = 5
const ART_DIR = 'art/'

const fail = (msg: string): never => {
  throw new Error(`Invalid art manifest: ${msg}`)
}

function parseEntry(v: any, where: string): ArtEntry {
  if (!v || typeof v !== 'object') return fail(`${where}: not an object`)
  if (typeof v.file !== 'string' || !v.file || v.file.startsWith('/')) fail(`${where}: file must be a relative path`)
  if (typeof v.name !== 'string' || !v.name) fail(`${where}: name required`)
  return { src: ART_DIR + v.file, name: v.name }
}

function parseList(v: unknown, where: string): ArtEntry[] {
  if (!Array.isArray(v)) return fail(`${where}: must be an array`)
  return v.map((e, i) => parseEntry(e, `${where}[${i}]`))
}

export function parseArtManifest(json: unknown): ArtManifest {
  const v = json as any
  if (!v || typeof v !== 'object') return fail('not an object')
  if (!v.monsters || typeof v.monsters !== 'object') fail('monsters required')
  const monsters = {} as Record<Species, ArtEntry[]>
  for (const s of SPECIES) {
    const list = parseList(v.monsters[s], `monsters.${s}`)
    if (list.length !== STAGES) fail(`monsters.${s}: needs ${STAGES} stages`)
    monsters[s] = list
  }
  if (!v.enemies || typeof v.enemies !== 'object') fail('enemies required')
  const enemies: Partial<Record<Grade, ArtEntry[]>> = {}
  for (const [key, list] of Object.entries(v.enemies)) {
    enemies[parseGradeKey(key, 'enemies')] = parseList(list, `enemies.${key}`)
  }
  const bosses: Partial<Record<Grade, ArtEntry>> = {}
  if (v.bosses !== undefined) {
    if (!v.bosses || typeof v.bosses !== 'object' || Array.isArray(v.bosses)) fail('bosses must be an object')
    for (const [key, entry] of Object.entries(v.bosses)) {
      if (Array.isArray(entry)) fail(`bosses.${key}: must be one entry`)
      bosses[parseGradeKey(key, 'bosses')] = parseEntry(entry, `bosses.${key}`)
    }
  }
  const fallbackEnemy = parseEntry(v.fallbackEnemy, 'fallbackEnemy')
  return { monsters, enemies, bosses, fallbackEnemy }
}

function parseGradeKey(key: string, where: string): Grade {
  const g = Number(key)
  if (!Number.isInteger(g) || g < 1 || g > 6) fail(`${where}: bad grade "${key}"`)
  return g as Grade
}

export async function loadArtManifest(): Promise<ArtManifest> {
  const res = await fetch(`${ART_DIR}art-manifest.json`)
  if (!res.ok) throw new Error(`Failed to load art manifest: ${res.status}`)
  return parseArtManifest(await res.json())
}

export function monsterArtByStage(m: ArtManifest, species: Species, stage: 1 | 2 | 3 | 4 | 5): ArtEntry {
  return m.monsters[species][stage - 1]
}

/** その学年の敵からランダムに1つ。いなければ fallbackEnemy */
export function pickEnemy(m: ArtManifest, grade: Grade, rng: Rng): ArtEntry {
  const list = m.enemies[grade]
  if (!list || list.length === 0) return m.fallbackEnemy
  return list[Math.min(list.length - 1, Math.floor(rng() * list.length))]
}

/** その学年のボス。いなければ fallbackEnemy */
export function bossArt(m: ArtManifest, grade: Grade): ArtEntry {
  return m.bosses[grade] ?? m.fallbackEnemy
}
