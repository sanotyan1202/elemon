import type { KanjiStrokes, Point } from '../strokes'
import { resample, strokeLength } from './geometry'
import {
  RESAMPLE_POINTS,
  TRACE_DIRECTION_MIN_LEN,
  TRACE_MEAN_THRESHOLD,
  TRACE_SHORT_MODEL,
  TRACE_TINY_DRAWN,
} from './config'

export type TraceResult =
  | { ok: true; stroke: number }
  | { ok: false; reason: 'far' | 'order' | 'direction' | 'tiny' }

/** 書き順（本来の順と alt のどれか）で、done の次に書いてよい画の番号 */
export function nextStrokes(model: KanjiStrokes, done: number[]): number[] {
  const n = model.pts.length
  if (done.length >= n) return []
  const orders: number[][] = [Array.from({ length: n }, (_, i) => i), ...(model.alt ?? [])]
  const out: number[] = []
  for (const order of orders) {
    if (done.every((s, i) => order[i] === s) && !out.includes(order[done.length])) out.push(order[done.length])
  }
  if (out.length > 0) return out
  // どの順番とも合わないとき（書き順の途中が崩れているなど）は本来の順で続ける
  for (let i = 0; i < n; i++) if (!done.includes(i)) return [i]
  return []
}

function meanDist(a: Point[], b: Point[]): number {
  let sum = 0
  for (let i = 0; i < a.length; i++) sum += Math.hypot(a[i][0] - b[i][0], a[i][1] - b[i][1])
  return sum / a.length
}

interface Fit {
  /** 向きのまま比べたときの平均のずれ */
  fwd: number
  /** 逆向きにしたときの平均のずれ */
  rev: number
  /** 手本の画が、向きを問えないほど短い */
  short: boolean
}

function fit(drawn: Point[], model: Point[]): Fit {
  const m = resample(model, RESAMPLE_POINTS)
  return {
    fwd: meanDist(drawn, m),
    rev: meanDist(drawn, [...m].reverse()),
    short: strokeLength(model) < TRACE_DIRECTION_MIN_LEN,
  }
}

/**
 * 手本の上をなぞった 1 本を判定する。位置はそろえず、その場所で比べる。
 * - 次に書いてよい画のどれかに、向きまで近い → ok
 * - 逆向きなら近い → direction（短い画は向きを問わず位置だけで見る）
 * - 次の画とは遠いが、まだ書いていない別の画に近い → order
 * - どれにも遠い → far、短すぎる → tiny
 */
export function judgeTraceStroke(drawn: Point[], model: KanjiStrokes, done: number[]): TraceResult {
  if (drawn.length === 0) return { ok: false, reason: 'tiny' }
  const next = nextStrokes(model, done)
  const rest = model.pts.map((_, i) => i).filter((i) => !done.includes(i))
  // 点のように短い画が次の候補にあるときは、短いだけでは「ちいさすぎ」にしない（位置で見る）
  if (
    strokeLength(drawn) < TRACE_TINY_DRAWN &&
    next.every((i) => strokeLength(model.pts[i]) >= TRACE_SHORT_MODEL)
  ) {
    return { ok: false, reason: 'tiny' }
  }
  const d = resample(drawn, RESAMPLE_POINTS)

  let best = -1
  let bestCost = Infinity
  let reversed = false
  for (const i of next) {
    const f = fit(d, model.pts[i])
    if (f.short) {
      const c = Math.min(f.fwd, f.rev)
      if (c <= TRACE_MEAN_THRESHOLD && c < bestCost) {
        best = i
        bestCost = c
      }
    } else if (f.fwd <= TRACE_MEAN_THRESHOLD && f.fwd < f.rev) {
      if (f.fwd < bestCost) {
        best = i
        bestCost = f.fwd
      }
    } else if (f.rev <= TRACE_MEAN_THRESHOLD || f.fwd <= TRACE_MEAN_THRESHOLD) {
      reversed = true
    }
  }
  if (best >= 0) return { ok: true, stroke: best }
  if (reversed) return { ok: false, reason: 'direction' }

  for (const i of rest) {
    if (next.includes(i)) continue
    const f = fit(d, model.pts[i])
    if (Math.min(f.fwd, f.rev) <= TRACE_MEAN_THRESHOLD) return { ok: false, reason: 'order' }
  }
  return { ok: false, reason: 'far' }
}
