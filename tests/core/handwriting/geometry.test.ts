import { describe, expect, it } from 'vitest'
import type { Point } from '../../../src/core/strokes'
import { fitToTemplate, normalize, resample, strokeDistance } from '../../../src/core/handwriting/geometry'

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