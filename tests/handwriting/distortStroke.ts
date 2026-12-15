import type { Rng } from '../../src/core/random'
import type { Point } from '../../src/core/strokes'

/**
 * 片側（始点か終点）だけを、画の長さの frac 倍だけ縮める（frac > 0）／のばす（frac < 0・端の向きのまま）。
 * 子どもが手本の途中で止めたり、はみ出したりするまね。
 */
export function cutEnd(s: readonly Point[], frac: number, atStart: boolean): Point[] {
  const pts: Point[] = atStart ? [...s].reverse() : [...s]
  // 終点側を処理して、始点側のときは最後に戻す
  const seg = (a: Point, b: Point): number => Math.hypot(b[0] - a[0], b[1] - a[1])
  let total = 0
  for (let i = 1; i < pts.length; i++) total += seg(pts[i - 1], pts[i])
  const out: Point[] = pts.map((p) => [p[0], p[1]] as Point)
  if (frac < 0) {
    const a = out[out.length - 2]
    const e = out[out.length - 1]
    const n = seg(a, e) || 1
    const d = -frac * total
    out.push([e[0] + ((e[0] - a[0]) / n) * d, e[1] + ((e[1] - a[1]) / n) * d])
  } else {
    let rem = frac * total
    while (out.length > 2) {
      const a = out[out.length - 2]
      const b = out[out.length - 1]
      const l = seg(a, b)
      if (l > rem) {
        const t = (l - rem) / l
        out[out.length - 1] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
        break
      }
      rem -= l
      out.pop()
    }
  }
  return atStart ? out.reverse() : out
}

export interface StrokeDistortOptions {
  /** 位置のずれの最大（縦横それぞれ ±、字の大きさ=1） */
  shift: number
  /** 点ごとのゆらぎの最大 */
  jitter: number
  /** 長さの拡大縮小（重心を中心に 1±scale） */
  scale: number
  /** 傾きの最大（±度、重心を中心に） */
  rotateDeg: number
}

/** 子どもが手本をなぞるときの 1 本のぶれ（位置 ±0.03・揺れ・長さ ±15%・傾き ±8°） */
export const TRACE_MILD: StrokeDistortOptions = { shift: 0.03, jitter: 0.012, scale: 0.15, rotateDeg: 8 }

const sym = (rng: Rng, m: number): number => (rng() * 2 - 1) * m

/** 1 本の画だけを崩す（向きはそのまま）。字全体の distort.ts の 1 本版 */
export function distortStroke(s: readonly Point[], o: StrokeDistortOptions, rng: Rng): Point[] {
  const gx = s.reduce((a, p) => a + p[0], 0) / s.length
  const gy = s.reduce((a, p) => a + p[1], 0) / s.length
  const k = 1 + sym(rng, o.scale)
  const rad = (sym(rng, o.rotateDeg) * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const dx = sym(rng, o.shift)
  const dy = sym(rng, o.shift)
  return s.map(([x, y]) => {
    const px = (x - gx) * k
    const py = (y - gy) * k
    return [
      gx + px * cos - py * sin + dx + sym(rng, o.jitter),
      gy + px * sin + py * cos + dy + sym(rng, o.jitter),
    ] as Point
  })
}
