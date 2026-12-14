import { describe, it, expect } from 'vitest'
import { makeReadingChoices } from '../../src/core/choices'
import { seededRng } from '../../src/core/random'
import type { Example, KanjiEntry } from '../../src/core/types'

const ex = (char: string, targetReading: string): Example => ({
  id: 'x1',
  char,
  segments: [{ t: char, r: targetReading, target: true }],
  targetReading,
})
const k = (char: string, readings: string[]): KanjiEntry => ({
  char,
  grade: 1,
  readings,
  strokeCount: 3,
})

const check = (c: string[], correct: string) => {
  expect(c).toHaveLength(4)
  expect(new Set(c).size).toBe(4)
  expect(c.filter((x) => x === correct)).toHaveLength(1)
}

describe('makeReadingChoices', () => {
  it('山にのぼる: 4つ・重複なし・正解1つ・同じ漢字の別読みを含む', () => {
    const grade = [k('山', ['やま', 'さん']), k('川', ['かわ', 'せん']), k('日', ['ひ', 'にち'])]
    for (let s = 1; s <= 20; s++) {
      const c = makeReadingChoices(ex('山', 'やま'), grade, seededRng(s))
      check(c, 'やま')
      expect(c).toContain('さん')
    }
  })

  it('同じ漢字の読みが正解と同じ文字列だけでも重複しない', () => {
    const grade = [k('山', ['やま', 'やま']), k('川', ['かわ', 'せん'])]
    for (let s = 1; s <= 20; s++) {
      check(makeReadingChoices(ex('山', 'やま'), grade, seededRng(s)), 'やま')
    }
  })

  it('別の漢字が同じ読みを持っても正解は1回だけ', () => {
    const grade = [k('日', ['ひ', 'にち']), k('火', ['ひ', 'か']), k('月', ['つき', 'げつ'])]
    for (let s = 1; s <= 20; s++) {
      check(makeReadingChoices(ex('日', 'ひ'), grade, seededRng(s)), 'ひ')
    }
  })

  it('漢字が1字しかなくても4つ返る', () => {
    const grade = [k('山', ['やま', 'さん'])]
    for (let s = 1; s <= 20; s++) {
      check(makeReadingChoices(ex('山', 'やま'), grade, seededRng(s)), 'やま')
    }
  })

  it('同じシードなら同じ結果', () => {
    const grade = [k('山', ['やま', 'さん']), k('川', ['かわ', 'せん']), k('日', ['ひ', 'にち'])]
    const a = makeReadingChoices(ex('山', 'やま'), grade, seededRng(7))
    const b = makeReadingChoices(ex('山', 'やま'), grade, seededRng(7))
    expect(a).toEqual(b)
  })
})
