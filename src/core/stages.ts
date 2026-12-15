import { enemyLevel } from './monster'
import type { Grade } from './types'

export interface Stage {
  id: string
  grade: Grade
  index: number
  chars: string[]
}
export interface GradeStages {
  grade: Grade
  stages: Stage[]
  bossId: string
}

const fail = (msg: string): never => {
  throw new Error(`Invalid stages data: ${msg}`)
}

export function parseStages(json: unknown): GradeStages[] {
  const root = json as any
  if (!root || typeof root !== 'object' || !root.grades || typeof root.grades !== 'object') return fail('grades missing')
  return Object.entries(root.grades).map(([key, v]: [string, any]) => {
    const grade = Number(key)
    if (!Number.isInteger(grade) || grade < 1 || grade > 6) fail(`bad grade ${key}`)
    if (!v || !Array.isArray(v.stages)) fail(`grade ${key}: stages must be an array`)
    if (!v.boss || typeof v.boss.id !== 'string') fail(`grade ${key}: boss.id required`)
    const stages: Stage[] = v.stages.map((s: any, index: number) => {
      if (!s || typeof s.id !== 'string') fail(`grade ${key}: stage id must be a string`)
      if (!Array.isArray(s.chars) || s.chars.length === 0 || s.chars.some((c: unknown) => typeof c !== 'string')) {
        fail(`stage ${s.id}: chars must be a non-empty string array`)
      }
      return { id: s.id, grade: grade as Grade, index, chars: s.chars }
    })
    return { grade: grade as Grade, stages, bossId: v.boss.id }
  })
}

export async function loadStages(): Promise<GradeStages[]> {
  const res = await fetch('./data/stages.json')
  if (!res.ok) throw new Error(`Failed to load ./data/stages.json: ${res.status}`)
  return parseStages(await res.json())
}

/** ステージ・ボスの id から 敵のレベル。どちらでもなければ null */
export function enemyLevelOf(all: GradeStages[], id: string): number | null {
  for (const g of all) {
    if (g.bossId === id) return enemyLevel(g.grade, 'boss', g.stages.length)
    const s = g.stages.find((x) => x.id === id)
    if (s) return enemyLevel(g.grade, s.index, g.stages.length)
  }
  return null
}

export function findStage(all: GradeStages[], id: string): Stage | null {
  for (const g of all) {
    const s = g.stages.find((x) => x.id === id)
    if (s) return s
  }
  return null
}
