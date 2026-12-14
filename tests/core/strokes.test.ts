import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseGradeData } from '../../src/core/data'
import { parseStrokeSet } from '../../src/core/strokes'

const good = () => ({
  一: { d: ['M10,50 C30,50 80,50 100,50'], pts: [[[0.1, 0.5], [0.5, 0.5], [0.9, 0.5]]] },
})

describe('parseStrokeSet', () => {
  it('returns valid data as is', () => {
    expect(parseStrokeSet(good())).toEqual(good())
  })
  it('throws on non-object input', () => {
    expect(() => parseStrokeSet(null)).toThrow(Error)
    expect(() => parseStrokeSet([])).toThrow(Error)
  })
  it('throws when d and pts lengths differ', () => {
    const s: any = good()
    s['一'].d.push('M0,0')
    expect(() => parseStrokeSet(s)).toThrow(Error)
  })
  it('throws when a point is outside 0..1', () => {
    const s: any = good()
    s['一'].pts[0][1] = [1.5, 0.5]
    expect(() => parseStrokeSet(s)).toThrow(Error)
  })
  it('throws on malformed points', () => {
    const s: any = good()
    s['一'].pts[0][0] = [0.1]
    expect(() => parseStrokeSet(s)).toThrow(Error)
  })
})

describe('public/data/strokes-g1.json', () => {
  const set = parseStrokeSet(JSON.parse(readFileSync('public/data/strokes-g1.json', 'utf8')))
  const grade = parseGradeData(JSON.parse(readFileSync('public/data/grade1.json', 'utf8')))
  it('covers every grade 1 kanji with a matching stroke count', () => {
    for (const k of grade.kanji) {
      expect(set[k.char], k.char).toBeDefined()
      expect(set[k.char].pts.length, k.char).toBe(k.strokeCount)
    }
  })
  it('has known stroke counts', () => {
    expect(set['一'].pts.length).toBe(1)
    expect(set['三'].pts.length).toBe(3)
    expect(set['火'].pts.length).toBe(4)
  })
})
