import { describe, expect, it } from 'vitest'
import type { Point } from '../../../src/core/strokes'
import { judge } from '../../../src/core/handwriting/judge'

// 「十」: 0 = 横線、1 = 縦線
const JU: Point[][] = [
  [[0.1, 0.5], [0.3, 0.5], [0.5, 0.5], [0.7, 0.5], [0.9, 0.5]],
  [[0.5, 0.1], [0.5, 0.3], [0.5, 0.5], [0.5, 0.7], [0.5, 0.9]],
]

// 「口」に近い3画の字
const KUCHI: Point[][] = [
  [[0.2, 0.2], [0.2, 0.5], [0.2, 0.8]],
  [[0.2, 0.2], [0.5, 0.2], [0.8, 0.2], [0.8, 0.5], [0.8, 0.8]],
  [[0.2, 0.8], [0.5, 0.8], [0.8, 0.8]],
]

const reversed = (s: Point[]): Point[] => [...s].reverse()

describe('judge', () => {
  it('accepts the template itself', () => {
    const r = judge(JU, JU)
    expect(r).toEqual({ ok: true, reason: null, badStrokes: [], matches: [0, 1] })
  })

  it('rejects a missing stroke as stroke-count', () => {
    expect(judge([JU[0]], JU)).toEqual({ ok: false, reason: 'stroke-count', badStrokes: [], matches: [] })
  })

  it('rejects an extra one-point stroke as stroke-count', () => {
    const drawn = [...JU, [[0.5, 0.5]] as Point[]]
    expect(judge(drawn, JU)).toEqual({ ok: false, reason: 'stroke-count', badStrokes: [], matches: [] })
  })

  it('ignores empty (0-point) strokes', () => {
    const r = judge([[], JU[0], JU[1]], JU)
    expect(r.ok).toBe(true)
    expect(r.reason).toBeNull()
  })

  it('rejects (and terminates on) a stroke containing NaN points', () => {
    const drawn: Point[][] = [JU[0], [[NaN, NaN], [0.5, 0.9]]]
    const r = judge(drawn, JU)
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('shape')
    expect([...r.matches].sort()).toEqual([0, 1])
  })

  it('does not care about stroke order or direction', () => {
    const r = judge([reversed(KUCHI[2]), KUCHI[0], reversed(KUCHI[1])], KUCHI)
    expect(r.ok).toBe(true)
    expect(r.matches).toEqual([1, 2, 0])
    const r2 = judge([reversed(JU[1]), reversed(JU[0])], JU)
    expect(r2.ok).toBe(true)
    expect(r2.matches).toEqual([1, 0])
  })

  it('accepts a shifted and scaled copy (position and size are ignored)', () => {
    const drawn = JU.map((s) => s.map(([x, y]) => [x * 0.5 + 0.3, y * 0.5 + 0.1] as Point))
    expect(judge(drawn, JU).ok).toBe(true)
  })

  it('rejects 十 with the horizontal line moved far down and reports that stroke', () => {
    const drawn: Point[][] = [JU[0].map(([x, y]) => [x, y + 0.4] as Point), JU[1]]
    const r = judge(drawn, JU)
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('shape')
    expect(r.badStrokes).toEqual([0])
    expect(r.matches).toEqual([0, 1])
  })

  it('marks only the moved stroke in 十 (horizontal shifted down by 0.3), not the vertical', () => {
    const drawn: Point[][] = [JU[0].map(([x, y]) => [x, y + 0.3] as Point), JU[1]]
    const r = judge(drawn, JU)
    expect(r.ok).toBe(false)
    expect(r.badStrokes).toEqual([0])
  })

  it('marks only the moved stroke in 十 even when strokes are drawn in another order and direction', () => {
    const drawn: Point[][] = [reversed(JU[1]), reversed(JU[0]).map(([x, y]) => [x, y + 0.3] as Point)]
    const r = judge(drawn, JU)
    expect(r.ok).toBe(false)
    expect(r.badStrokes).toEqual([0])
    expect(r.matches).toEqual([1, 0])
  })

  it('reports only the moved stroke when the character has many strokes', () => {
    // 横線 4 本の字で、2 本目だけを右へ大きくずらす
    const SAN: Point[][] = [
      [[0.2, 0.2], [0.5, 0.2], [0.8, 0.2]],
      [[0.25, 0.5], [0.5, 0.5], [0.75, 0.5]],
      [[0.1, 0.8], [0.5, 0.8], [0.9, 0.8]],
      [[0.1, 0.95], [0.5, 0.95], [0.9, 0.95]],
    ]
    const drawn = SAN.map((s, i) => (i === 1 ? s.map(([x, y]) => [x + 0.35, y] as Point) : s))
    const r = judge(drawn, SAN)
    expect(r.ok).toBe(false)
    expect(r.badStrokes).toEqual([1])
  })
  it('rejects a drawing whose longest side is under MIN_DRAWN_SIZE as too-small', () => {
    const tiny = JU.map((s) => s.map(([x, y]) => [x * 0.1 + 0.4, y * 0.1 + 0.4] as Point))
    expect(judge(tiny, JU)).toEqual({ ok: false, reason: 'too-small', badStrokes: [], matches: [] })
  })

  it('still accepts a normal-size (but smaller than the box) copy', () => {
    const small = JU.map((s) => s.map(([x, y]) => [x * 0.3 + 0.35, y * 0.3 + 0.35] as Point))
    expect(judge(small, JU).ok).toBe(true)
  })
})
