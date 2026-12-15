import type { KanjiStrokes, Point } from '../strokes'
import { NORMALIZE_SPREAD, TRACE_DIRECTION_MIN_LEN, TRACE_TAP_DRAWN } from './config'
import { normalizeBySpread, strokeLength } from './geometry'
import { judge, type JudgeResult } from './judge'
import { strokeDirection } from './trace'

export interface OrderResult {
  ok: boolean
  /** order: 書いた順番が ちがう、direction: 線の向きが ちがう */
  reason: 'order' | 'direction' | null
  /** 手本の画の番号（順番の ずれた画・向きが 逆の画） */
  badStrokes: number[]
}

/**
 * 形が 合っていた（judge の ok）字の 書き順を たしかめる。
 * matches[手本の画] = 書いた画（judge の結果）。書いた順に 手本の画を ならべ、本来の順か alt の どれかなら 〇。
 * 向きは じゅんびと 同じ きめ方（strokeDirection）。anyDirection の画・ごく短い画（点・ちょん）は 見ない。
 */
export function checkStrokeOrder(drawn: Point[][], model: KanjiStrokes, matches: number[]): OrderResult {
  const strokes = drawn.filter((s) => s.length > 0)
  const n = model.pts.length
  if (matches.length !== n || strokes.length !== n) return { ok: true, reason: null, badStrokes: [] }
  // seq[書いた順] = 手本の画
  const seq: number[] = []
  matches.forEach((d, t) => {
    seq[d] = t
  })
  const orders: number[][] = [Array.from({ length: n }, (_, i) => i), ...(model.alt ?? [])]
  if (!orders.some((o) => o.every((t, k) => seq[k] === t))) {
    return { ok: false, reason: 'order', badStrokes: seq.flatMap((t, k) => (t !== k ? [t] : [])).sort((a, b) => a - b) }
  }
  const t = normalizeBySpread(model.pts as Point[][], NORMALIZE_SPREAD)
  const d = normalizeBySpread(strokes, NORMALIZE_SPREAD)
  const reversed = model.pts.flatMap((s, i) => {
    if (model.anyDirection?.includes(i)) return []
    if (strokeLength(s as Point[]) < TRACE_DIRECTION_MIN_LEN) return []
    const ds = d[matches[i]]
    if (strokeLength(ds) < TRACE_TAP_DRAWN) return []
    return strokeDirection(ds, t[i]) < 0 ? [i] : []
  })
  if (reversed.length > 0) return { ok: false, reason: 'direction', badStrokes: reversed }
  return { ok: true, reason: null, badStrokes: [] }
}

/** 書きバトルの 判定: 形（judge）が 合っていたら、書き順・向きも たしかめる */
export function judgeWriting(drawn: Point[][], model: KanjiStrokes): JudgeResult {
  const r = judge(drawn, model.pts as Point[][])
  if (!r.ok) return r
  const o = checkStrokeOrder(drawn, model, r.matches)
  if (o.ok) return r
  return { ok: false, reason: o.reason, badStrokes: o.badStrokes, matches: r.matches }
}
