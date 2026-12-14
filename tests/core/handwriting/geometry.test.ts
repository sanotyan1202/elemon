import { describe, expect, it } from 'vitest'
import type { Point } from '../../../src/core/strokes'
import {
  endpointDistance,
  endpointOverhang,
  fitToTemplate,
  normalize,
  normalizeBySpread,
  resample,
  strokeDistance,
  strokeLength,
} from '../../../src/core/handwriting/geometry'

describe('resample', () => {
  it('places n points evenly along the length', () => {
    const r = resample([[0, 0], [1, 0]], 5)
    expect(r).toHaveLength(5)
    ;[0, 0.25, 0.5, 0.75, 1].forEach((x, i) => {
      expect(r[i][0]).toBeCloseTo(x)
      expect(r[i][1]).toBeCloseTo(0)
    })
  })

  it('repeats a single point n times without NaN', () => {
    const r = resample([[0.3, 0.3]], 4)
    expect(r).toHaveLength(4)
    for (const p of r) {
      expect(p[0]).toBeCloseTo(0.3)
      expect(p[1]).toBeCloseTo(0.3)
    }
  })

  it('handles zero-length strokes and does not mutate input', () => {
    const input: Point[] = [[0.2, 0.2], [0.2, 0.2]]
    const r = resample(input, 3)
    expect(r.every((p) => p[0] === 0.2 && p[1] === 0.2)).toBe(true)
    expect(input).toHaveLength(2)
  })
})

describe('normalize', () => {
  it('maps a horizontal line to x 0..1 keeping y 0.5', () => {
    const [s] = normalize([[[0.1, 0.5], [0.9, 0.5]]])
    expect(s[0][0]).toBeCloseTo(0)
    expect(s[1][0]).toBeCloseTo(1)
    expect(s[0][1]).toBeCloseTo(0.5)
    expect(s[1][1]).toBeCloseTo(0.5)
  })

  it('maps a vertical line to y 0..1 keeping x 0.5', () => {
    const [s] = normalize([[[0.4, 0.2], [0.4, 0.6]]])
    expect(s[0][1]).toBeCloseTo(0)
    expect(s[1][1]).toBeCloseTo(1)
    expect(s[0][0]).toBeCloseTo(0.5)
    expect(s[1][0]).toBeCloseTo(0.5)
  })

  it('moves a single repeated point to the center without NaN', () => {
    const out = normalize([[[0.7, 0.2], [0.7, 0.2]]])
    for (const p of out[0]) {
      expect(p[0]).toBeCloseTo(0.5)
      expect(p[1]).toBeCloseTo(0.5)
      expect(Number.isFinite(p[0]) && Number.isFinite(p[1])).toBe(true)
    }
  })
})

describe('strokeDistance', () => {
  const a: Point[] = [[0, 0], [0.5, 0.2], [1, 0.4]]
  it('is 0 against its own reverse', () => {
    expect(strokeDistance(a, [...a].reverse())).toBe(0)
  })
  it('is about the shift for a shifted copy', () => {
    const b = a.map(([x, y]) => [x, y + 0.1] as Point)
    expect(strokeDistance(a, b)).toBeCloseTo(0.1)
  })
})

describe('fitToTemplate', () => {
  it('maps a scaled/shifted copy of the template back onto the template', () => {
    const template: Point[][] = [
      [[0.2, 0.3], [0.8, 0.3]],
      [[0.5, 0.1], [0.5, 0.9]],
    ]
    const drawn = template.map((s) => s.map(([x, y]) => [x * 0.5 + 0.1, y * 0.5 + 0.3] as Point))
    const out = fitToTemplate(drawn, template)
    out.forEach((s, i) =>
      s.forEach((p, j) => {
        expect(p[0]).toBeCloseTo(template[i][j][0])
        expect(p[1]).toBeCloseTo(template[i][j][1])
      }),
    )
  })
  it('returns [] strokes untouched for an empty template', () => {
    expect(fitToTemplate([[[0.1, 0.1]]], [])).toHaveLength(1)
  })
})

describe('normalizeBySpread', () => {
  it('centers the length-weighted centroid at 0.5 and scales by the spread', () => {
    // 長さ 2 の横線: 重心 (1, 0)、二乗平均距離 sqrt(1/3)
    const [s] = normalizeBySpread([[[0, 0], [2, 0]]], 2)
    const r = Math.sqrt(1 / 3)
    expect(s[0][0]).toBeCloseTo(0.5 - 1 / (2 * r))
    expect(s[1][0]).toBeCloseTo(0.5 + 1 / (2 * r))
    expect(s[0][1]).toBeCloseTo(0.5)
  })

  it('does not care about point density or position/size', () => {
    const a = normalizeBySpread([[[0, 0], [1, 0], [1, 1]]], 2.6)
    const b = normalizeBySpread([[[5, 5], [6, 5], [7, 5], [7, 6], [7, 7]]], 2.6)
    expect(b[0][0][0]).toBeCloseTo(a[0][0][0])
    expect(b[0][0][1]).toBeCloseTo(a[0][0][1])
    expect(b[0][4][0]).toBeCloseTo(a[0][2][0])
    expect(b[0][4][1]).toBeCloseTo(a[0][2][1])
  })

  it('falls back to the bounding box when there is no length (dots only)', () => {
    expect(normalizeBySpread([[[0.3, 0.3]], [[0.7, 0.7]]], 2.6)).toEqual(normalize([[[0.3, 0.3]], [[0.7, 0.7]]]))
  })
})

describe('strokeLength', () => {
  it('sums the segment lengths', () => {
    expect(strokeLength([[0, 0], [3, 0], [3, 4]])).toBeCloseTo(7)
    expect(strokeLength([[1, 1]])).toBe(0)
  })
})

describe('endpointDistance', () => {
  it('is the larger endpoint gap, using the closer of the two directions', () => {
    const a: Point[] = [[0, 0], [1, 0]]
    expect(endpointDistance(a, [[0, 0.1], [1, 0.3]])).toBeCloseTo(0.3)
    // 向きが逆でも同じ
    expect(endpointDistance(a, [[1, 0.3], [0, 0.1]])).toBeCloseTo(0.3)
  })
})

describe('endpointOverhang', () => {
  // 横線 y=0.3 と、その線から下へ伸びる縦線
  const bar: Point[] = [[0.1, 0.3], [0.5, 0.3], [0.9, 0.3]]
  const down = (top: number): Point[] => [[0.5, top], [0.5, 0.6], [0.5, 0.9]]

  it('is positive when the end sticks out past the other stroke', () => {
    expect(endpointOverhang(down(0.05), true, bar)).toBeCloseTo(0.25)
  })

  it('is negative when the end stops short of the other stroke', () => {
    expect(endpointOverhang(down(0.4), true, bar)).toBeCloseTo(-0.1)
  })

  it('measures the far end too (the judge ignores far values)', () => {
    expect(endpointOverhang(down(0.05), false, bar)).toBeCloseTo(-0.6)
  })

  it('is NaN when the end is beyond the ends of the other stroke', () => {
    expect(endpointOverhang([[1.2, 0.1], [1.2, 0.9]], true, bar)).toBeNaN()
  })

  it('is NaN at a bend where the two sides disagree', () => {
    // 「く」の字に折れた画の、折れ目の外側の点
    const bent: Point[] = [[0.2, 0.2], [0.5, 0.5], [0.2, 0.8]]
    // 端 (0.7,0.5) に最も近いのは折れ目 (0.5,0.5)。真ん中の点 (0.55,0.62) は
    // 上の線から見ると反対側、下の線から見ると同じ側 → 決めない
    expect(endpointOverhang([[0.7, 0.5], [0.55, 0.62], [0.4, 0.74]], true, bent)).toBeNaN()
  })
})
