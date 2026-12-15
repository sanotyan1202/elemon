import type { Grade } from './types'

export type Point = readonly [number, number]
export interface KanjiStrokes {
  d: string[]
  pts: Point[][]
  /** 学校で認められる別の書き順（d・pts の番号の並べ替え） */
  alt?: number[][]
  /** 向きを問わない画の番号（学校の書き方の向きが確かでない画） */
  anyDirection?: number[]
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
  if (v.alt !== undefined) {
    if (!Array.isArray(v.alt)) fail(`${c}: alt must be an array`)
    for (const a of v.alt) if (!isPermutation(a, v.pts.length)) fail(`${c}: alt must be a permutation of the strokes`)
  }
  if (v.anyDirection !== undefined) {
    const a = v.anyDirection
    const ok =
      Array.isArray(a) &&
      a.every((i: unknown, k: number) => Number.isInteger(i) && (i as number) >= 0 && (i as number) < v.pts.length && a.indexOf(i) === k)
    if (!ok) fail(`${c}: anyDirection must be distinct stroke indices`)
  }
  return v as KanjiStrokes
}

function isPermutation(a: unknown, n: number): boolean {
  if (!Array.isArray(a) || a.length !== n) return false
  const seen = new Set<number>()
  for (const i of a) {
    if (!Number.isInteger(i) || i < 0 || i >= n || seen.has(i)) return false
    seen.add(i)
  }
  return true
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
