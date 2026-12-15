import type { Rng } from '../../src/core/random'
import type { Point } from '../../src/core/strokes'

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
