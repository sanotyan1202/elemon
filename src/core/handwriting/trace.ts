import type { KanjiStrokes, Point } from '../strokes'
import { resample, strokeLength } from './geometry'
import {
  RESAMPLE_POINTS,
  TRACE_DIRECTION_MIN_LEN,
  TRACE_MEAN_THRESHOLD,
  TRACE_MIN_COVER,
  TRACE_PTWISE_DIRECTION_LEN,
  TRACE_SHORT_MODEL,
  TRACE_TAP_DRAWN,
  TRACE_TINY_DRAWN,
} from './config'

export type TraceResult =
  | { ok: true; stroke: number }
  | { ok: false; reason: 'far' | 'order' | 'direction' | 'tiny' | 'short' }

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

interface Fit {
  /** なぞった各点から手本の線までの距離（最も近い点まで）の平均 */
  err: number
  /** 手本の線の上で、なぞった線が進んだ長さ（手本の長さに対する割合）。負なら逆向き */
  span: number
  /** 手本の画が、向きを問えないほど短い */
  short: boolean
}

/**
 * なぞった線の各点を手本の線（折れ線）に最も近い点へ当てる。位置はそろえない。
 * 手本の途中で止めた・はみ出した線でも、線上の距離で比べるので、長さの片寄りで「ずれ」が増えない。
 */
function fit(drawn: Point[], model: Point[]): Fit {
  const cum: number[] = [0]
  for (let i = 1; i < model.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(model[i][0] - model[i - 1][0], model[i][1] - model[i - 1][1]))
  }
  const total = cum[cum.length - 1]
  const pos: number[] = []
  let sum = 0
  for (const p of drawn) {
    let best = Infinity
    let at = 0
    for (let i = 1; i < model.length; i++) {
      const a = model[i - 1]
      const vx = model[i][0] - a[0]
      const vy = model[i][1] - a[1]
      const l2 = vx * vx + vy * vy
      const u = l2 < 1e-12 ? 0 : Math.min(1, Math.max(0, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / l2))
      const d = Math.hypot(p[0] - a[0] - u * vx, p[1] - a[1] - u * vy)
      if (d < best) {
        best = d
        at = cum[i - 1] + u * (cum[i] - cum[i - 1])
      }
    }
    if (model.length === 1) {
      best = Math.hypot(p[0] - model[0][0], p[1] - model[0][1])
    }
    sum += best
    pos.push(at)
  }
  const k = Math.max(1, Math.floor(drawn.length / 4))
  const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length
  // 向きは始めと終わりの 1/4 の平均で決め（ゆらぎに強く）、進んだ長さは両端の点で測る
  let sign = mean(pos.slice(-k)) - mean(pos.slice(0, k)) >= 0 ? 1 : -1
  if (total < TRACE_PTWISE_DIRECTION_LEN) {
    // 短めの画は線上の位置が曲がりでぶれやすいので、向きは点どうしの対応（向きのまま／逆向き）の近さで決める
    const m = resample(model, drawn.length)
    let fw = 0
    let bw = 0
    for (let i = 0; i < drawn.length; i++) {
      fw += Math.hypot(drawn[i][0] - m[i][0], drawn[i][1] - m[i][1])
      const r = m[m.length - 1 - i]
      bw += Math.hypot(drawn[i][0] - r[0], drawn[i][1] - r[1])
    }
    sign = fw <= bw ? 1 : -1
    // 短めの画は進んだ長さも線上の位置では測れない（止めた・はみ出したも小さな差）ので、全部なぞったものとして扱う
    return { err: sum / drawn.length, span: sign, short: total < TRACE_DIRECTION_MIN_LEN }
  }
  const span = total < 1e-9 ? 1 : (sign * Math.abs(pos[pos.length - 1] - pos[0])) / total
  return { err: sum / drawn.length, span, short: total < TRACE_DIRECTION_MIN_LEN }
}

/**
 * 書いた線が 手本の画の 向きどおりか（1）、逆向きか（-1）。じゅんび（なぞり）と 同じ きめ方。
 * 両方とも 同じ大きさ・位置に そろえてから 呼ぶ。
 */
export function strokeDirection(drawn: Point[], model: Point[]): 1 | -1 {
  if (drawn.length === 0 || model.length === 0) return 1
  return fit(resample(drawn, RESAMPLE_POINTS), model).span < 0 ? -1 : 1
}

/**
 * 手本の上をなぞった 1 本を判定する。位置はそろえず、その場所で比べる。
 * - 次に書いてよい画のどれかに、向きまで近く、手本の大半をなぞっている → ok
 * - 逆向き → direction（点のようにごく短い画は向きを問わず位置だけで見る）
 * - 位置は合うが、手本の途中までしか書いていない → short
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
  // ごく短くなぞった線（ちょん）は、向きがぶれるだけなので向きは問わない
  const tapLike = strokeLength(drawn) < TRACE_TAP_DRAWN

  let best = -1
  let bestCost = Infinity
  let reversed = false
  let stoppedShort = false
  for (const i of next) {
    const f = fit(d, model.pts[i])
    if (f.err > TRACE_MEAN_THRESHOLD) continue
    if (f.short) {
      if (f.err < bestCost) {
        best = i
        bestCost = f.err
      }
    } else if (f.span < 0 && !tapLike && !model.anyDirection?.includes(i)) {
      reversed = true
    } else if (Math.abs(f.span) < TRACE_MIN_COVER) {
      stoppedShort = true
    } else if (f.err < bestCost) {
      best = i
      bestCost = f.err
    }
  }
  if (best >= 0) return { ok: true, stroke: best }
  if (reversed) return { ok: false, reason: 'direction' }
  if (stoppedShort) return { ok: false, reason: 'short' }

  for (const i of rest) {
    if (next.includes(i)) continue
    const f = fit(d, model.pts[i])
    if (f.err <= TRACE_MEAN_THRESHOLD && (f.short || Math.abs(f.span) >= TRACE_MIN_COVER)) {
      return { ok: false, reason: 'order' }
    }
  }
  return { ok: false, reason: 'far' }
}
