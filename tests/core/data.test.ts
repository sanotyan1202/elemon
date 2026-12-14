import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseGradeData } from '../../src/core/data'
import { questionId } from '../../src/core/types'
import { tinyFixture } from '../fixtures'

const clone = () => structuredClone(tinyFixture) as any

describe('parseGradeData', () => {
  it('returns valid data as is', () => {
    expect(parseGradeData(structuredClone(tinyFixture))).toEqual(tinyFixture)
  })
  it('throws on non-object input', () => {
    expect(() => parseGradeData(null)).toThrow(Error)
    expect(() => parseGradeData({})).toThrow(Error)
  })
  it('throws when there is no target segment', () => {
    const d = clone()
    delete d.examples[0].segments.find((s: any) => s.target).target
    expect(() => parseGradeData(d)).toThrow(Error)
  })
  it('throws when there are two target segments', () => {
    const d = clone()
    d.examples[0].segments.push({ ...d.examples[0].segments.find((s: any) => s.target) })
    expect(() => parseGradeData(d)).toThrow(Error)
  })
  it('throws when target t differs from char', () => {
    const d = clone()
    d.examples[0].segments.find((s: any) => s.target).t = '山'
    expect(() => parseGradeData(d)).toThrow(Error)
  })
  it('throws when target r differs from targetReading', () => {
    const d = clone()
    d.examples[0].targetReading = 'ちがう'
    expect(() => parseGradeData(d)).toThrow(Error)
  })
  it('throws when an example char is not in kanji', () => {
    const d = clone()
    d.kanji = d.kanji.filter((k: any) => k.char !== d.examples[0].char)
    expect(() => parseGradeData(d)).toThrow(/not in kanji/)
  })
  it('throws on duplicate example ids', () => {
    const d = clone()
    d.examples[1].id = d.examples[0].id
    expect(() => parseGradeData(d)).toThrow(/duplicate/)
  })
  it('throws when a segment with kanji has no r', () => {
    const d = clone()
    d.examples[0].segments.push({ t: '山' })
    expect(() => parseGradeData(d)).toThrow(/needs r/)
  })
  it('validates extraReadings', () => {
    const d = clone()
    d.kanji[0].extraReadings = ['いつ']
    expect(() => parseGradeData(d)).not.toThrow()
    d.kanji[0].extraReadings = [1]
    expect(() => parseGradeData(d)).toThrow(/extraReadings/)
  })
  it('rejects duplicate readings and readings/extraReadings overlap', () => {
    const dup = clone()
    dup.kanji[0].readings = [dup.kanji[0].readings[0], dup.kanji[0].readings[0]]
    expect(() => parseGradeData(dup)).toThrow(/duplicate reading/)
    const overlap = clone()
    overlap.kanji[0].extraReadings = [overlap.kanji[0].readings[0]]
    expect(() => parseGradeData(overlap)).toThrow(/duplicate reading/)
    const dupExtra = clone()
    dupExtra.kanji[0].extraReadings = ['いつ', 'いつ']
    expect(() => parseGradeData(dupExtra)).toThrow(/duplicate reading/)
  })
  it('accepts a kanji segment that has r', () => {
    const d = clone()
    d.examples[0].segments.push({ t: '山', r: 'やま' })
    expect(() => parseGradeData(d)).not.toThrow()
  })
})

describe('questionId', () => {
  it('joins example id and type', () => {
    expect(questionId('1-山-1', 'read')).toBe('1-山-1:read')
  })
})

describe('public/data/grade1.json', () => {
  const raw = JSON.parse(readFileSync('public/data/grade1.json', 'utf8'))
  const grades = JSON.parse(readFileSync('public/data/kanji-grades.json', 'utf8'))
  const data = parseGradeData(raw)
  it('has 12+ kanji, each with an example', () => {
    expect(data.kanji.length).toBeGreaterThanOrEqual(12)
    for (const k of data.kanji) {
      expect(data.examples.filter((e) => e.char === k.char).length).toBeGreaterThanOrEqual(1)
    }
    for (const c of '一二三山川木日月火水上下本') {
      expect(data.kanji.some((k) => k.char === c)).toBe(true)
    }
  })
  it('has a sound-change example for 本', () => {
    expect(data.examples.some((e) => e.char === '本' && e.targetReading === 'ぽん')).toBe(true)
  })
  it('kanji-grades covers every kanji in grade1 and in all sentences', () => {
    const han = /[\u4e00-\u9fff]/g
    for (const k of data.kanji) expect(grades[k.char]).toBe(1)
    for (const e of data.examples) {
      for (const s of e.segments) {
        for (const c of s.t.match(han) ?? []) expect(grades[c], c).toBeDefined()
      }
    }
  })
})
