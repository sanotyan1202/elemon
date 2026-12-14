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
  /** 画の向きを逆にする確率 */
  reverseProb: number
  /** 画の順番を入れ替えるか */
  shuffle: boolean
}

export const MILD: DistortOptions = {
  shift: 0.08,
  scale: [0.75, 1.1],
  rotateDeg: 6,
  jitter: 0.012,
  strokeShift: 0.03,
  reverseProb: 0.5,
  shuffle: true,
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
    const pts = s.map(([x, y]) => {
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
