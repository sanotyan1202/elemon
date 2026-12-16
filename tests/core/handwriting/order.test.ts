import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { judge } from '../../../src/core/handwriting/judge'
import { checkStrokeOrder, judgeWriting } from '../../../src/core/handwriting/order'
import { seededRng } from '../../../src/core/random'
import { parseStrokeSet, type KanjiStrokes, type Point } from '../../../src/core/strokes'
import { CHILD, distort, ROUGH } from '../../handwriting/distort'

const set = Object.assign(
  {},
  ...[1, 2]
    .filter((g) => existsSync(`public/data/strokes-g${g}.json`))
    .map((g) => parseStrokeSet(JSON.parse(readFileSync(`public/data/strokes-g${g}.json`, 'utf8')))),
) as ReturnType<typeof parseStrokeSet>

const ten: KanjiStrokes = {
  d: ['', ''],
  pts: [
    [[0.1, 0.5], [0.5, 0.5], [0.9, 0.5]],
    [[0.5, 0.1], [0.5, 0.5], [0.5, 0.9]],
  ],
}
const rev = (s: readonly Point[]): Point[] => [...s].reverse()

describe('checkStrokeOrder', () => {
  it('accepts the strokes in the model order and direction', () => {
    const drawn = ten.pts.map((s) => [...s])
    expect(checkStrokeOrder(drawn, ten, [0, 1])).toEqual({ ok: true, reason: null, badStrokes: [] })
  })

  it('rejects a different order (order) and marks the strokes out of place', () => {
    const drawn = [[...ten.pts[1]], [...ten.pts[0]]]
    expect(checkStrokeOrder(drawn, ten, [1, 0])).toEqual({ ok: false, reason: 'order', badStrokes: [0, 1] })
  })

  it('accepts an alternative order', () => {
    const model = { ...ten, alt: [[1, 0]] }
    const drawn = [[...ten.pts[1]], [...ten.pts[0]]]
    expect(checkStrokeOrder(drawn, model, [1, 0]).ok).toBe(true)
  })

  it('rejects a reversed stroke (direction)', () => {
    const drawn = [[...ten.pts[0]], rev(ten.pts[1])]
    expect(checkStrokeOrder(drawn, ten, [0, 1])).toEqual({ ok: false, reason: 'direction', badStrokes: [1] })
  })

  it('does not check the direction of anyDirection strokes', () => {
    const drawn = [[...ten.pts[0]], rev(ten.pts[1])]
    expect(checkStrokeOrder(drawn, { ...ten, anyDirection: [1] }, [0, 1]).ok).toBe(true)
  })

  it('does not check the direction of tiny model strokes', () => {
    const dot: KanjiStrokes = { d: ['', ''], pts: [[[0.48, 0.1], [0.52, 0.14]], ten.pts[0]] }
    const drawn = [rev(dot.pts[0]), [...ten.pts[0]]]
    expect(checkStrokeOrder(drawn, dot, [0, 1]).ok).toBe(true)
  })

  it('judgeWriting reports order after the shape passed, and the shape first', () => {
    const swapped = [[...ten.pts[1]], [...ten.pts[0]]]
    const r = judgeWriting(swapped, ten)
    expect(r).toMatchObject({ ok: false, reason: 'order' })
    expect(r.matches).toEqual([1, 0])
    expect(judgeWriting([[...ten.pts[0]]], ten).reason).toBe('stroke-count')
    expect(judgeWriting(ten.pts.map((s) => [...s]), ten).ok).toBe(true)
  })
})

describe('stroke order on real data (1st and 2nd grade)', () => {
  const chars = Object.keys(set)

  it('accepts child-like writing in the right order when the shape passes (>= 99%)', () => {
    const rng = seededRng(11)
    const o = { ...CHILD, reverseProb: 0, shuffle: false }
    let shapeOk = 0
    let orderOk = 0
    const fails: string[] = []
    for (const c of chars) {
      for (let i = 0; i < 10; i++) {
        const drawn = distort(set[c].pts, o, rng)
        const r = judge(drawn, set[c].pts)
        if (!r.ok) continue
        shapeOk++
        if (checkStrokeOrder(drawn, set[c], r.matches).ok) orderOk++
        else fails.push(c)
      }
    }
    expect(shapeOk).toBeGreaterThan(chars.length * 5)
    expect(orderOk / shapeOk, `fails: ${fails.slice(0, 20).join('')}`).toBeGreaterThanOrEqual(0.99)
  })

  it('accepts rough writing in the right order when the shape passes (>= 99.5%: near-tie matches and bent strokes)', () => {
    const rng = seededRng(12)
    const o = { ...ROUGH, reverseProb: 0, shuffle: false }
    let shapeOk = 0
    let orderOk = 0
    const fails: string[] = []
    for (const c of chars) {
      for (let i = 0; i < 10; i++) {
        const drawn = distort(set[c].pts, o, rng)
        const r = judge(drawn, set[c].pts)
        if (!r.ok) continue
        shapeOk++
        if (checkStrokeOrder(drawn, set[c], r.matches).ok) orderOk++
        else fails.push(c)
      }
    }
    expect(orderOk / shapeOk, `fails: ${fails.slice(0, 20).join('')}`).toBeGreaterThanOrEqual(0.995)
  })

  it('still catches two neighboring strokes swapped in child-like writing (100%)', () => {
    const rng = seededRng(13)
    let tried = 0
    let caught = 0
    const missed: string[] = []
    for (const c of chars) {
      const m = set[c]
      const n = m.pts.length
      for (let s = 0; s + 1 < n; s++) {
        const order = Array.from({ length: n }, (_, i) => i)
        ;[order[s], order[s + 1]] = [order[s + 1], order[s]]
        if (m.alt?.some((a) => a.every((x, i) => x === order[i]))) continue
        const base = distort(m.pts, { ...CHILD, reverseProb: 0, shuffle: false }, rng)
        const drawn = order.map((k) => base[k])
        const r = judge(drawn, m.pts)
        if (!r.ok) continue
        tried++
        if (!checkStrokeOrder(drawn, m, r.matches).ok) caught++
        else missed.push(`${c}${s}`)
      }
    }
    expect(tried).toBeGreaterThan(500)
    expect(caught, `missed: ${missed.slice(0, 20).join(' ')}`).toBe(tried)
  })

  it('catches one long stroke written backwards (>= 95%)', () => {
    let tried = 0
    let caught = 0
    for (const c of chars) {
      const m = set[c]
      m.pts.forEach((s, i) => {
        if (m.anyDirection?.includes(i)) return
        const len = s.reduce((a, p, k) => (k === 0 ? 0 : a + Math.hypot(p[0] - s[k - 1][0], p[1] - s[k - 1][1])), 0)
        if (len < 0.25) return
        const drawn = m.pts.map((x, k) => (k === i ? rev(x) : [...x]))
        const r = judge(drawn, m.pts)
        if (!r.ok) return
        tried++
        if (!checkStrokeOrder(drawn, m, r.matches).ok) caught++
      })
    }
    expect(tried).toBeGreaterThan(100)
    expect(caught / tried).toBeGreaterThanOrEqual(0.95)
  })

  it('catches two strokes swapped when that order is not allowed', () => {
    let tried = 0
    let caught = 0
    for (const c of chars) {
      const m = set[c]
      const n = m.pts.length
      if (n < 2) continue
      const order = Array.from({ length: n }, (_, i) => i)
      ;[order[0], order[1]] = [order[1], order[0]]
      if (m.alt?.some((a) => a.every((x, i) => x === order[i]))) continue
      const drawn = order.map((k) => [...m.pts[k]])
      const r = judge(drawn, m.pts)
      if (!r.ok) continue
      tried++
      if (!checkStrokeOrder(drawn, m, r.matches).ok) caught++
    }
    expect(tried).toBeGreaterThan(50)
    expect(caught).toBe(tried)
  })
})
