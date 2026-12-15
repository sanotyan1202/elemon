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
      expect([1, 2, 3, 4, 5, 6], ch).toContain(k!.grade)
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

// 教科書で筆順が分かれる字（3〜6年）: 手本は KanjiVG（日文の教授用資料と同じ）の順、もう一方は alt で正解にする
describe('textbook-split orders in the built stroke data', () => {
  const load = (g: number) =>
    JSON.parse(readFileSync(`public/data/strokes-g${g}.json`, 'utf8')) as Record<
      string,
      { pts: number[][][]; alt?: number[][] }
    >
  const isVertical = (s: number[][]) => Math.abs(s[15][1] - s[0][1]) > 2 * Math.abs(s[15][0] - s[0][0])
  const isHorizontal = (s: number[][]) => Math.abs(s[15][0] - s[0][0]) > 2 * Math.abs(s[15][1] - s[0][1])
  it('済: 手本は 斉の下 ノ → 横 → 横 → 右のたて、alt で 右のたて → 横 → 横', () => {
    const k = load(6)['済']
    const p = k.pts
    expect(isHorizontal(p[8]) && isHorizontal(p[9])).toBe(true)
    expect(isVertical(p[10]) && p[10][0][0] > 0.65).toBe(true)
    expect(k.alt).toEqual([[0, 1, 2, 3, 4, 5, 6, 7, 10, 8, 9]])
  })
  it('編: 手本は 冂 → 横 → たて → たて、alt で たて → たて → 横', () => {
    const k = load(5)['編']
    const p = k.pts
    expect(isHorizontal(p[12])).toBe(true)
    expect(isVertical(p[13]) && isVertical(p[14])).toBe(true)
    expect(k.alt).toEqual([[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 14, 12]])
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
