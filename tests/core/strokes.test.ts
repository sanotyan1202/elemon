import { existsSync, readFileSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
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
  it('accepts alt orders that are permutations', () => {
    const s: any = {
      二: { d: ['M0,0', 'M1,1'], pts: [[[0.1, 0.1]], [[0.2, 0.2]]], alt: [[1, 0]] },
    }
    expect(parseStrokeSet(s)['二'].alt).toEqual([[1, 0]])
  })
  it('parseStrokeSet rejects an alt that is not a permutation', () => {
    const base = () => ({ d: ['M0,0', 'M1,1'], pts: [[[0.1, 0.1]], [[0.2, 0.2]]] })
    for (const alt of [[[0, 0]], [[0]], [[0, 2]], [[0, 1.5]], [0, 1], 'x', [['0', '1']]]) {
      expect(() => parseStrokeSet({ 二: { ...base(), alt } }), JSON.stringify(alt)).toThrow(Error)
    }
  })
  it('parseStrokeSet validates anyDirection', () => {
    const base = () => ({ d: ['M0,0', 'M1,1'], pts: [[[0.1, 0.1]], [[0.2, 0.2]]] })
    expect(parseStrokeSet({ 二: { ...base(), anyDirection: [1] } })['二'].anyDirection).toEqual([1])
    for (const a of [[2], [-1], [0, 0], [0.5], 'x', ['0']]) {
      expect(() => parseStrokeSet({ 二: { ...base(), anyDirection: a } }), JSON.stringify(a)).toThrow(Error)
    }
  })
})

type MasterEntry = { char: string; grade: number; strokeCount: number }
const master: MasterEntry[] = JSON.parse(readFileSync('data/source/kanji-master.json', 'utf8'))

// 3-6年は生成したら GRADES に足す（node scripts/build-strokes.mjs .cache/kanjivg/kanji <grade>）
const GRADES = [1, 2, 3, 4, 5, 6].filter((g) => existsSync(`public/data/strokes-g${g}.json`))

describe.each(GRADES)('public/data/strokes-g%i.json', (g) => {
  const file = `public/data/strokes-g${g}.json`
  const set = parseStrokeSet(JSON.parse(readFileSync(file, 'utf8')))
  const kanji = master.filter((k) => k.grade === g)
  it('has master kanji for this grade', () => {
    expect(kanji.length).toBeGreaterThan(0)
  })
  it('covers every master kanji with a matching stroke count', () => {
    for (const k of kanji) {
      expect(set[k.char], k.char).toBeDefined()
      expect(set[k.char].pts.length, k.char).toBe(k.strokeCount)
    }
  })
  it('has no kanji outside the grade', () => {
    expect(Object.keys(set).length).toBe(kanji.length)
  })
  it('samples 16 points per stroke', () => {
    for (const [ch, s] of Object.entries(set)) {
      for (const stroke of s.pts) expect(stroke.length, ch).toBe(16)
    }
  })
  it('is smaller than 2 MiB', () => {
    expect(statSync(file).size).toBeLessThan(2 * 1024 * 1024)
  })
})

describe('known stroke counts (g1)', () => {
  const set = parseStrokeSet(JSON.parse(readFileSync('public/data/strokes-g1.json', 'utf8')))
  it('matches', () => {
    expect(set['一'].pts.length).toBe(1)
    expect(set['三'].pts.length).toBe(3)
    expect(set['火'].pts.length).toBe(4)
  })
})
