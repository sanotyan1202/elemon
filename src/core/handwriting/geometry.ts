import type { Point } from '../strokes'

const dist = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1])

export function resample(stroke: Point[], n: number): Point[] {
  if (stroke.length === 0 || n <= 0) return []
  const cum: number[] = [0]
  for (let i = 1; i < stroke.length; i++) cum.push(cum[i - 1] + dist(stroke[i - 1], stroke[i]))
  const total = cum[cum.length - 1]
  if (stroke.length === 1 || total < 1e-12) {
    return Array.from({ length: n }, () => [stroke[0][0], stroke[0][1]] as Point)
  }
  if (n === 1) return [[stroke[0][0], stroke[0][1]]]
  const out: Point[] = []
  let seg = 1
  for (let k = 0; k < n; k++) {
    const target = (total * k) / (n - 1)
    while (seg < cum.length - 1 && cum[seg] < target) seg++
    const len = cum[seg] - cum[seg - 1]
    const t = len < 1e-12 ? 0 : Math.min(1, Math.max(0, (target - cum[seg - 1]) / len))
    const p = stroke[seg - 1]
    const q = stroke[seg]
    out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t])
  }
  return out
}

export function normalize(strokes: Point[][]): Point[][] {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const s of strokes) {
    for (const [x, y] of s) {
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
    }
  }
  if (minX === Infinity) return strokes.map((s) => s.map((p) => [p[0], p[1]] as Point))
  const longest = Math.max(maxX - minX, maxY - minY)
  const scale = longest < 1e-6 ? 1 : 1 / longest
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  return strokes.map((s) =>
    s.map(([x, y]) => [(x - cx) * scale + 0.5, (y - cy) * scale + 0.5] as Point),
  )
}

function meanDistance(a: Point[], b: Point[]): number {
  let sum = 0
  for (let i = 0; i < a.length; i++) sum += dist(a[i], b[i])
  return sum / a.length
}

export function strokeDistance(a: Point[], b: Point[]): number {
  if (a.length === 0 || a.length !== b.length) return Infinity
  const forward = meanDistance(a, b)
  const backward = meanDistance(a, [...b].reverse())
  return Math.min(forward, backward)
}

/**
 * Map drawn strokes into the template's own bounding box (0..1 coords):
 * normalize the drawn strokes (longest side 1, centered), then scale by the
 * template's long side and center them on the template's bbox center.
 */
export function fitToTemplate(drawn: Point[][], template: Point[][]): Point[][] {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const s of template) {
    for (const [x, y] of s) {
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
    }
  }
  if (minX === Infinity) return normalize(drawn)
  const L = Math.max(maxX - minX, maxY - minY)
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  return normalize(drawn).map((s) =>
    s.map(([x, y]) => [cx + (x - 0.5) * L, cy + (y - 0.5) * L] as Point),
  )
}