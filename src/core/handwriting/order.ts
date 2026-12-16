import type { KanjiStrokes, Point } from '../strokes'
import {
  NORMALIZE_SPREAD,
  ORDER_TIE_MARGIN,
  RESAMPLE_POINTS,
  STROKE_THRESHOLD,
  TRACE_DIRECTION_MIN_LEN,
  TRACE_TAP_DRAWN,
} from './config'
import { endpointGap, normalizeBySpread, resample, strokeDistance, strokeLength } from './geometry'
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
 * 似た画が ならぶ字（雨の 点・言の 横画 など）で、judge の 対応が 書いた順と ほとんど 同じ近さの 別の対応に
 * 割れたときは、書いた順どおりの 対応を つかう（tiedOrder）。
 * 向きは じゅんびと 同じ きめ方（strokeDirection）に、両端の 近さも 逆向きと 言えるときだけ ✕。
 * anyDirection の画・ごく短い画（点・ちょん）は 見ない。
 */
export function checkStrokeOrder(drawn: Point[][], model: KanjiStrokes, matches: number[]): OrderResult {
  const strokes = drawn.filter((s) => s.length > 0)
  const n = model.pts.length
  if (matches.length !== n || strokes.length !== n) return { ok: true, reason: null, badStrokes: [] }
  const t = normalizeBySpread(model.pts as Point[][], NORMALIZE_SPREAD)
  const d = normalizeBySpread(strokes, NORMALIZE_SPREAD)
  // seq[書いた順] = 手本の画
  const seq: number[] = []
  matches.forEach((dk, tk) => {
    seq[dk] = tk
  })
  const orders: number[][] = [Array.from({ length: n }, (_, i) => i), ...(model.alt ?? [])]
  let used = matches
  if (!orders.some((o) => o.every((tk, k) => seq[k] === tk))) {
    const tie = tiedOrder(t, d, matches, orders)
    if (!tie) {
      return { ok: false, reason: 'order', badStrokes: seq.flatMap((tk, k) => (tk !== k ? [tk] : [])).sort((a, b) => a - b) }
    }
    used = tie
  }
  const reversed = model.pts.flatMap((s, i) => {
    if (model.anyDirection?.includes(i)) return []
    if (strokeLength(s as Point[]) < TRACE_DIRECTION_MIN_LEN) return []
    const ds = d[used[i]]
    if (strokeLength(ds) < TRACE_TAP_DRAWN) return []
    if (strokeDirection(ds, t[i]) >= 0) return []
    // 曲がった画（乚 など）を 少し 傾けて 書くと、線上の位置だけでは 逆に 見えることがある。
    // 始点・終点も 逆向きの方が 近いときだけ 逆向きとする
    return endpointGap(t[i], ds, true) < endpointGap(t[i], ds, false) ? [i] : []
  })
  if (reversed.length > 0) return { ok: false, reason: 'direction', badStrokes: reversed }
  return { ok: true, reason: null, badStrokes: [] }
}

/**
 * 書いた順どおり（本来の順か alt）に 対応させても、形の 近さが judge の 対応と ほぼ 同じなら、その対応を 返す。
 * 入れかわる画は どれも 1画の 上限（STROKE_THRESHOLD）以内で、入れかわる画の 平均距離の 増え方が
 * ORDER_TIE_MARGIN 以下のとき だけ。本当に 順番を まちがえた字は、入れかえると 位置や形が 合わなくなるので ✕ のまま。
 */
function tiedOrder(t: Point[][], d: Point[][], matches: number[], orders: number[][]): number[] | null {
  const tr = t.map((s) => resample(s, RESAMPLE_POINTS))
  const dr = d.map((s) => resample(s, RESAMPLE_POINTS))
  const cost = (row: number, col: number): number => {
    const x = strokeDistance(tr[row], dr[col])
    return Number.isFinite(x) ? x : Infinity
  }
  for (const o of orders) {
    // alt[手本の画] = 書いた画（書いた k 番目は 手本の o[k]）
    const alt: number[] = []
    o.forEach((tk, k) => {
      alt[tk] = k
    })
    let diff = 0
    let count = 0
    let fits = true
    for (let row = 0; row < alt.length && fits; row++) {
      if (alt[row] === matches[row]) continue
      const a = cost(row, alt[row])
      if (!(a <= STROKE_THRESHOLD)) fits = false
      diff += a - cost(row, matches[row])
      count++
    }
    if (fits && count > 0 && diff / count <= ORDER_TIE_MARGIN) return alt
  }
  return null
}

/** 書きバトルの 判定: 形（judge）が 合っていたら、書き順・向きも たしかめる */
export function judgeWriting(drawn: Point[][], model: KanjiStrokes): JudgeResult {
  const r = judge(drawn, model.pts as Point[][])
  if (!r.ok) return r
  const o = checkStrokeOrder(drawn, model, r.matches)
  if (o.ok) return r
  return { ok: false, reason: o.reason, badStrokes: o.badStrokes, matches: r.matches }
}
