import type { Point } from '../strokes'
import { assignMinCost } from './assign'
import { MEAN_THRESHOLD, MIN_DRAWN_SIZE, RESAMPLE_POINTS, STROKE_THRESHOLD } from './config'
import { normalize, resample, strokeDistance } from './geometry'

export interface JudgeResult {
  ok: boolean
  /** ok のとき null */
  reason: 'stroke-count' | 'too-small' | 'shape' | null
  /** ずれていた「手本の」画の番号（0始まり）。stroke-count のときは [] */
  badStrokes: number[]
  /** matches[手本の画] = 対応した書いた画の番号（stroke-count のときは []） */
  matches: number[]
}

/** NaN / Infinity でハンガリアン法が壊れないよう、距離はこの値で頭打ちにする */
const DISTANCE_CAP = 10

export function judge(drawn: Point[][], template: Point[][]): JudgeResult {
  const strokes = drawn.filter((s) => s.length > 0)
  if (strokes.length !== template.length || template.length === 0) {
    return { ok: false, reason: 'stroke-count', badStrokes: [], matches: [] }
  }
  const xs = strokes.flat().map((p) => p[0])
  const ys = strokes.flat().map((p) => p[1])
  const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))
  if (size < MIN_DRAWN_SIZE) return { ok: false, reason: 'too-small', badStrokes: [], matches: [] }
  const d = normalize(strokes).map((s) => resample(s, RESAMPLE_POINTS))
  const t = normalize(template).map((s) => resample(s, RESAMPLE_POINTS))
  // 行 = 手本の画、列 = 書いた画
  const cost = t.map((ts) =>
    d.map((ds) => {
      const x = strokeDistance(ts, ds)
      // NaN（壊れた入力）や Infinity も「とても遠い」として扱う
      return Number.isFinite(x) ? Math.min(x, DISTANCE_CAP) : DISTANCE_CAP
    }),
  )
  const matches = assignMinCost(cost)
  const dists = matches.map((col, row) => cost[row][col])
  const badStrokes = dists.flatMap((x, i) => (x > STROKE_THRESHOLD ? [i] : []))
  const mean = dists.reduce((a, b) => a + b, 0) / dists.length
  const ok = badStrokes.length === 0 && mean <= MEAN_THRESHOLD
  return { ok, reason: ok ? null : 'shape', badStrokes, matches }
}
