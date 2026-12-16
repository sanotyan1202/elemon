import type { Rng } from '../../src/core/random'
import type { Point } from '../../src/core/strokes'

/** 「人が普通に書いた程度のぶれ」を作るための設定 */
export interface DistortOptions {
  /** 全体の平行移動の最大量（字の大きさ=1 に対して、縦横それぞれ ±） */
  shift: number
  /** 拡大縮小の範囲（縦横それぞれ別々にこの範囲から選ぶ） */
  scale: [number, number]
  /** 全体の回転の最大角度（±度） */
  rotateDeg: number
  /** 各点のゆらぎの最大量（±） */
  jitter: number
  /** 画ごとの平行移動の最大量（±） */
  strokeShift: number
  /** 画ごとの長さの拡大縮小（その画の重心を中心に 1±strokeScale） */
  strokeScale: number
  /** 画ごとの傾き（その画の重心を中心に ±度） */
  strokeRotateDeg: number
  /** 画の向きを逆にする確率 */
  reverseProb: number
  /** 画の順番を入れ替えるか */
  shuffle: boolean
  /**
   * 画の片方の端（どちらかを乱数で選ぶ）を、その画の長さの ±endWobble 倍まで
   * のばす（端の向きのまま延長）／ちぢめる（線に沿って削る）。子どもが「はね・止め」の
   * 長さをそろえられないことのまね。0 のときは乱数を使わない（MILD・REALISTIC の結果を変えないため）。
   */
  endWobble?: number
}

export const MILD: DistortOptions = {
  shift: 0.08,
  scale: [0.75, 1.1],
  rotateDeg: 6,
  jitter: 0.012,
  strokeShift: 0.03,
  strokeScale: 0,
  strokeRotateDeg: 0,
  reverseProb: 0.5,
  shuffle: true,
}

/** MILD に、画ごとの長さ・傾きのぶれを足したもの */
export const REALISTIC: DistortOptions = { ...MILD, strokeScale: 0.15, strokeRotateDeg: 8 }

/** 子どもらしいぶれ: REALISTIC に、画の端の長さのぶれ（±15%）を足したもの */
export const CHILD: DistortOptions = { ...REALISTIC, endWobble: 0.15 }

/** もっと崩した字（config.ts の調整記録の ROUGH）: 画ごとのずれ 0.05・長さ ±22%・傾き ±12°・端 ±22% */
export const ROUGH: DistortOptions = { ...CHILD, strokeShift: 0.05, strokeScale: 0.22, strokeRotateDeg: 12, endWobble: 0.22 }

const segLen = (a: Point, b: Point): number => Math.hypot(b[0] - a[0], b[1] - a[1])

/** 画の終点側を frac×長さ だけのばす（frac>0、終点の向きに延長）／ちぢめる（frac<0、線に沿って削る） */
function adjustTail(s: Point[], frac: number): Point[] {
  const out = s.map((p) => [p[0], p[1]] as Point)
  if (out.length < 2) return out
  let total = 0
  for (let i = 1; i < out.length; i++) total += segLen(out[i - 1], out[i])
  if (total < 1e-9) return out
  const delta = frac * total
  if (delta > 0) {
    // 終点の向き: 終点から長さの約 10% 戻った点 → 終点
    let back = 0
    let k = out.length - 1
    while (k > 0 && back < 0.1 * total) {
      back += segLen(out[k - 1], out[k])
      k--
    }
    const e = out[out.length - 1]
    const n = segLen(out[k], e) || 1
    out.push([e[0] + ((e[0] - out[k][0]) / n) * delta, e[1] + ((e[1] - out[k][1]) / n) * delta])
    return out
  }
  let rem = -delta
  while (out.length > 2) {
    const a = out[out.length - 2]
    const b = out[out.length - 1]
    const seg = segLen(a, b)
    if (seg > rem) {
      const t = (seg - rem) / seg
      out[out.length - 1] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
      return out
    }
    rem -= seg
    out.pop()
  }
  return out
}

/** 片方の端の長さをぶらす。endWobble が 0 のときは乱数を使わない */
function wobbleEnd(s: Point[], o: DistortOptions, rng: Rng): Point[] {
  const m = o.endWobble ?? 0
  if (m === 0) return s
  const atStart = rng() < 0.5
  const frac = sym(rng, m)
  if (!atStart) return adjustTail(s, frac)
  return adjustTail([...s].reverse(), frac).reverse()
}

/** 画を重心のまわりで拡大縮小・回転する。量が 0 のときは乱数を使わない（MILD の結果を変えないため） */
function perStroke(s: Point[], o: DistortOptions, rng: Rng): Point[] {
  if (o.strokeScale === 0 && o.strokeRotateDeg === 0) return s
  const k = o.strokeScale === 0 ? 1 : 1 + sym(rng, o.strokeScale)
  const rad = o.strokeRotateDeg === 0 ? 0 : (sym(rng, o.strokeRotateDeg) * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const gx = s.reduce((a, p) => a + p[0], 0) / s.length
  const gy = s.reduce((a, p) => a + p[1], 0) / s.length
  return s.map(([x, y]) => {
    const px = (x - gx) * k
    const py = (y - gy) * k
    return [gx + px * cos - py * sin, gy + px * sin + py * cos] as Point
  })
}

const between = (rng: Rng, lo: number, hi: number): number => lo + (hi - lo) * rng()
const sym = (rng: Rng, m: number): number => between(rng, -m, m)

export function distort(t: Point[][], o: DistortOptions, rng: Rng): Point[][] {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const s of t) {
    for (const [x, y] of s) {
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
      minY = Math.min(minY, y)
      maxY = Math.max(maxY, y)
    }
  }
  if (minX === Infinity) return t.map((s) => s.map((p) => [p[0], p[1]] as Point))
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2

  const sx = between(rng, o.scale[0], o.scale[1])
  const sy = between(rng, o.scale[0], o.scale[1])
  const rad = (sym(rng, o.rotateDeg) * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const dx = sym(rng, o.shift)
  const dy = sym(rng, o.shift)

  const out = t.map((s) => {
    const ox = sym(rng, o.strokeShift)
    const oy = sym(rng, o.strokeShift)
    const pts = perStroke(wobbleEnd(s, o, rng), o, rng).map(([x, y]) => {
      const px = (x - cx) * sx
      const py = (y - cy) * sy
      return [
        cx + px * cos - py * sin + dx + ox + sym(rng, o.jitter),
        cy + px * sin + py * cos + dy + oy + sym(rng, o.jitter),
      ] as Point
    })
    return rng() < o.reverseProb ? pts.reverse() : pts
  })

  if (o.shuffle) {
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1))
      ;[out[i], out[j]] = [out[j], out[i]]
    }
  }
  return out
}
