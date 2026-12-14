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

export function strokeLength(s: Point[]): number {
  let l = 0
  for (let i = 1; i < s.length; i++) l += dist(s[i - 1], s[i])
  return l
}

/**
 * 始点どうし・終点どうしのずれの大きい方。向きは問わない（近い方の組み合わせを使う）。
 * a, b は 1 点以上。
 */
export function endpointDistance(a: Point[], b: Point[]): number {
  return Math.min(endpointGap(a, b, false), endpointGap(a, b, true))
}

/** b を逆向きにしたとき（reversed）の、始点・終点のずれの大きい方 */
export function endpointGap(a: Point[], b: Point[], reversed: boolean): number {
  const a0 = a[0]
  const a1 = a[a.length - 1]
  const b0 = reversed ? b[b.length - 1] : b[0]
  const b1 = reversed ? b[0] : b[b.length - 1]
  return Math.max(dist(a0, b0), dist(a1, b1))
}

/**
 * 画 s の端（atStart なら始点、そうでなければ終点）が、別の画 o を
 * どれだけ「突き抜けて」いるか。
 *   + : o を越えて外へ出ている長さ（牛の縦画の上の端など）
 *   - : o に届いていない長さ（午の縦画の上の端が少し離れているなど）
 * 端から o への最も近い点が o の両端（o の外側）になるとき、
 * または o の折れ目で側の決め方が割れるときは NaN（この 2 画の間では測れない）。
 * 「越えたか」は、o の線に対して s の端と s の真ん中の点が反対側にあるかで決める。
 */
export function endpointOverhang(s: Point[], atStart: boolean, o: Point[]): number {
  if (s.length === 0 || o.length < 2) return NaN
  const e = atStart ? s[0] : s[s.length - 1]
  const q = s[Math.floor(s.length / 2)]
  let best = Infinity
  let bi = -1
  let bu = 0
  for (let i = 1; i < o.length; i++) {
    const a = o[i - 1]
    const vx = o[i][0] - a[0]
    const vy = o[i][1] - a[1]
    const l2 = vx * vx + vy * vy
    const u = l2 < 1e-12 ? 0 : Math.min(1, Math.max(0, ((e[0] - a[0]) * vx + (e[1] - a[1]) * vy) / l2))
    const d = Math.hypot(e[0] - a[0] - u * vx, e[1] - a[1] - u * vy)
    if (d < best) {
      best = d
      bi = i
      bu = u
    }
  }
  if (bi < 0 || !Number.isFinite(best)) return NaN
  // 最も近い点が o の始点・終点そのもの → e は o の外側にある
  if ((bi === 1 && bu <= 0) || (bi === o.length - 1 && bu >= 1)) return NaN
  const crossesAt = (k: number): boolean => {
    const a = o[k - 1]
    const b = o[k]
    const side = (p: Point) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])
    return side(e) * side(q) < 0
  }
  const past = crossesAt(bi)
  // 最も近い点が o の途中の折れ目のとき、前後どちらの線で見ても同じ側でなければ決めない
  if (bu <= 0 && bi > 1 && crossesAt(bi - 1) !== past) return NaN
  if (bu >= 1 && bi < o.length - 1 && crossesAt(bi + 1) !== past) return NaN
  return past ? best : -best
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
