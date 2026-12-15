import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { strokesFromSvg } from '../../scripts/build-strokes.mjs'

type Override = { order?: number[]; alt?: number[][]; anyDirection?: number[]; note: string }
type MasterEntry = { char: string; grade: number; strokeCount: number }

const overrides: Record<string, Override> = JSON.parse(
  readFileSync('data/source/stroke-order-overrides.json', 'utf8'),
)
const master: MasterEntry[] = JSON.parse(readFileSync('data/source/kanji-master.json', 'utf8'))
const byChar = new Map(master.map((k) => [k.char, k]))

const isPermutation = (a: unknown, n: number) =>
  Array.isArray(a) &&
  a.length === n &&
  [...a].sort((x, y) => x - y).every((v, i) => v === i)

describe('data/source/stroke-order-overrides.json', () => {
  it('stroke-order overrides are permutations of the kanji\'s strokes', () => {
    expect(Object.keys(overrides).length).toBeGreaterThan(0)
    for (const [ch, o] of Object.entries(overrides)) {
      const k = byChar.get(ch)
      expect(k, ch).toBeDefined()
      expect([1, 2], ch).toContain(k!.grade)
      expect(typeof o.note === 'string' && o.note.length > 0, ch).toBe(true)
      expect(o.order !== undefined || o.alt !== undefined || o.anyDirection !== undefined, ch).toBe(true)
      if (o.anyDirection !== undefined) {
        const a = o.anyDirection
        expect(a.length > 0, `${ch} anyDirection`).toBe(true)
        for (const [pos, i] of a.entries()) {
          expect(Number.isInteger(i) && i >= 0 && i < k!.strokeCount && a.indexOf(i) === pos, `${ch} anyDirection`).toBe(true)
        }
      }
      if (o.order !== undefined) expect(isPermutation(o.order, k!.strokeCount), `${ch} order`).toBe(true)
      if (o.alt !== undefined) {
        expect(Array.isArray(o.alt) && o.alt.length > 0, `${ch} alt`).toBe(true)
        for (const a of o.alt) expect(isPermutation(a, k!.strokeCount), `${ch} alt`).toBe(true)
      }
    }
  })
})

const fakeSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="109" height="109">
<g id="kvg:StrokePaths_04e8c">
<path id="kvg:04e8c-s1" d="M20,30 L90,30"/>
<path id="kvg:04e8c-s2" d="M10,80 L100,80"/>
</g>
</svg>`

describe('strokesFromSvg', () => {
  it('keeps the KanjiVG order without an override', () => {
    const s = strokesFromSvg(fakeSvg, '二')
    expect(s.d).toEqual(['M20,30 L90,30', 'M10,80 L100,80'])
    expect(s.alt).toBeUndefined()
    expect('alt' in s).toBe(false)
  })
  it('build applies the order override and writes alt', () => {
    const plain = strokesFromSvg(fakeSvg, '二')
    const s = strokesFromSvg(fakeSvg, '二', { order: [1, 0], alt: [[1, 0]], note: 'test' })
    expect(s.d).toEqual(['M10,80 L100,80', 'M20,30 L90,30'])
    expect(s.pts).toEqual([plain.pts[1], plain.pts[0]])
    expect(s.alt).toEqual([[1, 0]])
  })
  it('writes anyDirection and rejects bad indices', () => {
    expect(strokesFromSvg(fakeSvg, '二', { anyDirection: [1], note: 'x' }).anyDirection).toEqual([1])
    expect(() => strokesFromSvg(fakeSvg, '二', { anyDirection: [2], note: 'x' })).toThrow(Error)
    expect(() => strokesFromSvg(fakeSvg, '二', { anyDirection: [0, 0], note: 'x' })).toThrow(Error)
  })
  it('rejects an override that is not a permutation', () => {
    expect(() => strokesFromSvg(fakeSvg, '二', { order: [0, 0], note: 'x' })).toThrow(Error)
    expect(() => strokesFromSvg(fakeSvg, '二', { alt: [[0]], note: 'x' })).toThrow(Error)
  })
})
