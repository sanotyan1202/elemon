import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildStages } from '../../scripts/build-grades.mjs'

type MasterEntry = { char: string; grade: number }
const master: MasterEntry[] = JSON.parse(readFileSync('data/source/kanji-master.json', 'utf8'))
const fake = (n: number, grade = 1): MasterEntry[] =>
  Array.from({ length: n }, (_, i) => ({ char: String.fromCodePoint(0x4e00 + i), grade }))

describe('buildStages', () => {
  it('splits each grade into stages of 10 in master order and adds the remainder to the last stage', () => {
    const a = buildStages(fake(30), [1]).grades['1']
    expect(a.stages.map((s: { chars: string[] }) => s.chars.length)).toEqual([10, 10, 10])
    expect(a.stages.map((s: { id: string }) => s.id)).toEqual(['g1-01', 'g1-02', 'g1-03'])
    expect(a.boss).toEqual({ id: 'g1-boss' })
    const b = buildStages(fake(32), [1]).grades['1']
    expect(b.stages.map((s: { chars: string[] }) => s.chars.length)).toEqual([10, 10, 12])
    expect(b.stages[0].chars[0]).toBe(fake(32)[0].char)
  })

  it('stages.json has 8 stages for grade 1 and 16 for grade 2 and covers every kanji of the grade exactly once', () => {
    const json = JSON.parse(readFileSync('public/data/stages.json', 'utf8'))
    expect(json.grades['1'].stages).toHaveLength(8)
    expect(json.grades['2'].stages).toHaveLength(16)
    for (const g of [1, 2]) {
      const chars = json.grades[String(g)].stages.flatMap((s: { chars: string[] }) => s.chars)
      const expected = master.filter((k) => k.grade === g).map((k) => k.char)
      expect(chars).toEqual(expected)
      expect(new Set(chars).size).toBe(expected.length)
    }
  })
})
