import type { Grade } from './types'

export type Point = readonly [number, number]
export interface KanjiStrokes {
  d: string[]
  pts: Point[][]
}
export type StrokeSet = Record<string, KanjiStrokes>

const fail = (msg: string): never => {
  throw new Error(`Invalid stroke data: ${msg}`)
}

function parseKanjiStrokes(c: string, v: any): KanjiStrokes {
  if (!v || typeof v !== 'object') return fail(`${c}: not an object`)
  if (!Array.isArray(v.d) || v.d.some((s: unknown) => typeof s !== 'string')) fail(`${c}: d must be strings`)
  if (!Array.isArray(v.pts)) return fail(`${c}: pts must be an array`)
  if (v.d.length !== v.pts.length) fail(`${c}: d and pts length differ`)
  for (const stroke of v.pts) {
    if (!Array.isArray(stroke) || stroke.length === 0) fail(`${c}: empty stroke`)
    for (const p of stroke) {
      const ok =
        Array.isArray(p) &&
        p.length === 2 &&
        p.every((n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1)
      if (!ok) fail(`${c}: point must be [x, y] within 0..1`)
    }
  }
  return v as KanjiStrokes
}

export function parseStrokeSet(json: unknown): StrokeSet {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return fail('not an object')
  const out: StrokeSet = {}
  for (const [c, v] of Object.entries(json)) out[c] = parseKanjiStrokes(c, v)
  return out
}

export async function loadStrokes(grade: Grade): Promise<StrokeSet> {
  const path = `./data/strokes-g${grade}.json`
  const res = await fetch(path)
  if (!res.ok) throw new Error(`Failed to load ${path}: ${res.status}`)
  return parseStrokeSet(await res.json())
}
