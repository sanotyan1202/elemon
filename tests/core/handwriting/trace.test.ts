import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { judgeTraceStroke, nextStrokes } from '../../../src/core/handwriting/trace'
import { parseStrokeSet, type KanjiStrokes, type Point } from '../../../src/core/strokes'

const set = parseStrokeSet(JSON.parse(readFileSync('public/data/strokes-g1.json', 'utf8')))
const san = set['三']
const ichi = set['一']

const shifted = (s: readonly Point[], dx: number, dy: number): Point[] =>
  s.map(([x, y]) => [x + dx, y + dy] as Point)

describe('nextStrokes', () => {
  it('follows the school order and alt orders', () => {
    const fake: KanjiStrokes = { d: ['', '', ''], pts: san.pts, alt: [[1, 0, 2]] }
    expect(nextStrokes(fake, [])).toEqual([0, 1])
    expect(nextStrokes(fake, [1])).toEqual([0])
    expect(nextStrokes(fake, [0])).toEqual([1])
    expect(nextStrokes(fake, [0, 1])).toEqual([2])
    expect(nextStrokes(fake, [0, 1, 2])).toEqual([])
  })

  it('continues in school order when done matches no order', () => {
    expect(nextStrokes(san, [2])).toEqual([0])
  })
})

describe('judgeTraceStroke', () => {
  it('accepts the next stroke drawn on top of the model', () => {
    expect(judgeTraceStroke(san.pts[0], san, [])).toEqual({ ok: true, stroke: 0 })
    expect(judgeTraceStroke(shifted(san.pts[1], 0.02, -0.02), san, [0])).toEqual({ ok: true, stroke: 1 })
  })

  it('rejects a stroke drawn backwards as direction', () => {
    expect(judgeTraceStroke([...ichi.pts[0]].reverse(), ichi, [])).toEqual({ ok: false, reason: 'direction' })
  })

  it('rejects a later stroke as order', () => {
    expect(judgeTraceStroke(san.pts[2], san, [])).toEqual({ ok: false, reason: 'order' })
  })

  it('rejects a stroke far from every stroke as far', () => {
    // 1画目（y ≈ 0.2）の 上に はなれた 縦の線（2026-12-16 に ずれの上限を 0.12 に ゆるめたので、手本に 近づきすぎない 長さに した）
    const far: Point[] = [[0.5, 0.0], [0.5, 0.03], [0.5, 0.06], [0.5, 0.09], [0.5, 0.12]]
    expect(judgeTraceStroke(far, san, [])).toEqual({ ok: false, reason: 'far' })
  })

  it('rejects a touch as tiny when the model stroke is long', () => {
    const dot: Point[] = [[0.5, 0.2], [0.505, 0.2]]
    expect(judgeTraceStroke(dot, ichi, [])).toEqual({ ok: false, reason: 'tiny' })
  })

  it('accepts either order listed in alt', () => {
    const fake: KanjiStrokes = { d: ['', '', ''], pts: san.pts, alt: [[1, 0, 2]] }
    expect(judgeTraceStroke(san.pts[1], fake, [])).toEqual({ ok: true, stroke: 1 })
    expect(judgeTraceStroke(san.pts[0], fake, [])).toEqual({ ok: true, stroke: 0 })
    expect(judgeTraceStroke(san.pts[2], fake, [])).toEqual({ ok: false, reason: 'order' })
  })

  it('checks direction of short-ish strokes (考 5th stroke runs right to left)', () => {
    const g2 = parseStrokeSet(JSON.parse(readFileSync('public/data/strokes-g2.json', 'utf8')))
    const kou = g2['考'] ?? set['考']
    const done = [0, 1, 2, 3]
    expect(judgeTraceStroke(kou.pts[4], kou, done)).toEqual({ ok: true, stroke: 4 })
    expect(judgeTraceStroke([...kou.pts[4]].reverse(), kou, done)).toEqual({ ok: true, stroke: 4 })
    // 向きを問わない指定がない字では、同じ長さの画の逆向きは却下
    const plain: KanjiStrokes = { ...kou, anyDirection: undefined }
    expect(judgeTraceStroke([...plain.pts[4]].reverse(), plain, done)).toEqual({ ok: false, reason: 'direction' })
    // 指定のない画（5画目の次の画）は逆向きを却下
    const done5 = [0, 1, 2, 3, 4]
    expect(judgeTraceStroke([...kou.pts[5]].reverse(), kou, done5)).toEqual({ ok: false, reason: 'direction' })
  })

  it('accepts a long stroke that stops or overshoots a little, reports short when it stops far short', () => {
    const a = ichi.pts[0]
    const part = (f: number): Point[] => a.filter((_, i) => i <= Math.round(f * (a.length - 1)))
    expect(judgeTraceStroke(part(0.85), ichi, [])).toEqual({ ok: true, stroke: 0 })
    expect(judgeTraceStroke(part(0.4), ichi, [])).toEqual({ ok: false, reason: 'short' })
    const over: Point[] = [...a, [a[a.length - 1][0] + 0.1, a[a.length - 1][1]]]
    expect(judgeTraceStroke(over, ichi, [])).toEqual({ ok: true, stroke: 0 })
  })

  it('does not report direction for very short strokes', () => {
    const dot: KanjiStrokes = { d: [''], pts: [[[0.5, 0.5], [0.52, 0.53], [0.54, 0.56]]] }
    const r = judgeTraceStroke([[0.54, 0.56], [0.52, 0.53], [0.5, 0.5]], dot, [])
    expect(r).toEqual({ ok: true, stroke: 0 })
  })
})
