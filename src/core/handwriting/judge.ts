import type { Point } from '../strokes'
import { assignMinCost } from './assign'
import {
  ENDPOINT_THRESHOLD,
  LENGTH_RATIO_MIN,
  LENGTH_RATIO_MIN_LEN,
  MEAN_THRESHOLD,
  MIN_DRAWN_SIZE,
  NORMALIZE_SPREAD,
  OVERHANG_GAP,
  OVERHANG_MIN,
  OVERHANG_RANGE,
  OVERHANG_TEMPLATE_MIN,
  OVERHANG_TEMPLATE_PER_LEN,
  OVERHANG_TOUCH,
  RESAMPLE_POINTS,
  STROKE_THRESHOLD,
} from './config'
import { endpointGap, endpointOverhang, normalizeBySpread, resample, strokeDistance, strokeLength } from './geometry'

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
  const d = normalizeBySpread(strokes, NORMALIZE_SPREAD).map((s) => resample(s, RESAMPLE_POINTS))
  const t = normalizeBySpread(template, NORMALIZE_SPREAD).map((s) => resample(s, RESAMPLE_POINTS))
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
  // 書いた画を、対応した手本の画と同じ向きにそろえたもの（向きは問わないため）。
  // 向きは「両端のずれが小さい方」で決める。strokeDistance の向き（全点の平均距離が小さい方）とは
  // 違うことがある: 曲がった画や、端だけ長さが違う画では、平均では逆向きが近く見えても端どうしは
  // 順向きの方が合う。端・長さ・突き抜けの検査は端の対応が大事なので、端で決める。
  const aligned = matches.map((col, row) => {
    const reversed = endpointGap(t[row], d[col], true) < endpointGap(t[row], d[col], false)
    return reversed ? [...d[col]].reverse() : d[col]
  })
  const badStrokes = dists.flatMap((x, row) =>
    x > STROKE_THRESHOLD || !similarEnds(t[row], aligned[row]) || overhangDiffers(t, aligned, row) ? [row] : [],
  )
  const mean = dists.reduce((a, b) => a + b, 0) / dists.length
  const ok = badStrokes.length === 0 && mean <= MEAN_THRESHOLD
  return { ok, reason: ok ? null : 'shape', badStrokes, matches }
}

/** 端の位置と長さが手本の画と合っているか（ds は ts と同じ向きにそろえ済み） */
function similarEnds(ts: Point[], ds: Point[]): boolean {
  // NaN を含む壊れた画は「合っていない」
  if (!(endpointGap(ts, ds, false) <= ENDPOINT_THRESHOLD)) return false
  const lt = strokeLength(ts)
  const ld = strokeLength(ds)
  const longer = Math.max(lt, ld)
  return longer < LENGTH_RATIO_MIN_LEN || Math.min(lt, ld) / longer >= LENGTH_RATIO_MIN
}

/**
 * 手本の画 row の両端について、ほかの画ごとに「突き抜け」を比べる（午/牛・刀/力 など）。
 * (1) 手本が接しているのに、書いた画がはっきり突き抜けている
 * (2) 手本が（画の長さに見合った余裕をもって）突き抜けているのに、書いた画が接している
 * のどちらかなら true。(2) の余裕は、子どもが端を少し短く書いただけで ✕ にしないため。
 */
function overhangDiffers(t: Point[][], aligned: Point[][], row: number): boolean {
  for (let j = 0; j < t.length; j++) {
    if (j === row) continue
    for (const atStart of [true, false]) {
      const vt = endpointOverhang(t[row], atStart, t[j])
      const vd = endpointOverhang(aligned[row], atStart, aligned[j])
      if (!(Math.abs(vt) <= OVERHANG_RANGE && Math.abs(vd) <= OVERHANG_RANGE)) continue
      if (touching(vt) && vd > OVERHANG_MIN) return true
      const clear = OVERHANG_TEMPLATE_MIN + OVERHANG_TEMPLATE_PER_LEN * strokeLength(t[row])
      if (vt >= clear && touching(vd)) return true
    }
  }
  return false
}

/** 突き抜けの値が「接している」範囲か（少し届かない〜少し越える） */
function touching(v: number): boolean {
  return v > -OVERHANG_GAP && v < OVERHANG_TOUCH
}
