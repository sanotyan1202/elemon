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

  it('休める: 正解は「やす」ちょうど1つ・送り仮名つきの形は出ない', () => {
    const yasumeru: Example = {
      id: 'y1',
      char: '休',
      segments: [{ t: '休', r: 'やす', target: true }, { t: 'める' }],
      targetReading: 'やす',
      okurigana: 'める',
    }
    const grade = [k('休', ['やす.む', 'やす.まる', 'やす.める', 'キュウ']), k('下', ['した', 'さ.がる', 'くだ.る', 'カ'])]
    for (let s = 1; s <= 30; s++) {
      const c = makeReadingChoices(yasumeru, grade, seededRng(s))
      check(c, 'やす')
      expect(c).toContain('キュウ')
      expect(c.every((x) => !x.includes('.'))).toBe(true)
      for (const bad of ['やすむ', 'やすまる', 'やすめる', 'さがる', 'くだる']) expect(c).not.toContain(bad)
    }
  })

  it('同じ漢字の別読みは「.」より前だけで出る', () => {
    const grade = [k('登', ['のぼ.る', 'と']), k('川', ['かわ', 'せん'])]
    const seen = new Set<string>()
    for (let s = 1; s <= 20; s++) makeReadingChoices(ex('登', 'と'), grade, seededRng(s)).forEach((x) => seen.add(x))
    expect(seen.has('のぼ')).toBe(true)
    expect(seen.has('のぼる')).toBe(false)
    expect(seen.has('のぼ.る')).toBe(false)
  })

  it('生きる: 正解「い」。別の語幹（い.かす の い）は重複せず、うまれる/はえる等の語幹は出てよい', () => {
    const ikiru: Example = {
      id: 'i1',
      char: '生',
      segments: [{ t: '生', r: 'い', target: true }, { t: 'きて' }],
      targetReading: 'い',
      okurigana: 'き',
    }
    const grade = [k('生', ['い.きる', 'い.かす', 'う.まれる', 'は.える', 'セイ', 'ショウ']), k('川', ['かわ', 'せん'])]
    const seen = new Set<string>()
    for (let s = 1; s <= 40; s++) {
      const c = makeReadingChoices(ikiru, grade, seededRng(s))
      check(c, 'い')
      c.forEach((x) => seen.add(x))
    }
    expect(seen.has('う')).toBe(true)
    expect(seen.has('は')).toBe(true)
  })

  it('前方一致する読み（や / やま）も正解と別物なら出してよい', () => {
    const grade = [k('山', ['やま']), k('矢', ['や']), k('谷', ['やまと']), k('川', ['かわ']), k('日', ['ひ']), k('月', ['つき'])]
    const seen = new Set<string>()
    for (let s = 1; s <= 40; s++) {
      const c = makeReadingChoices(ex('山', 'やま'), grade, seededRng(s))
      check(c, 'やま')
      c.forEach((x) => seen.add(x))
    }
    expect(seen.has('や')).toBe(true)
  })

  it('音変化（がみ）: 正解はそのまま、濁点違いの「かみ」は出さない', () => {
    const tegami: Example = {
      id: 't1',
      char: '紙',
      segments: [{ t: '手' }, { t: '紙', r: 'がみ', target: true }],
      targetReading: 'がみ',
    }
    const grade = [k('紙', ['かみ', 'シ']), k('糸', ['いと', 'シ']), k('川', ['かわ', 'せん']), k('日', ['ひ', 'にち'])]
    for (let s = 1; s <= 40; s++) {
      const c = makeReadingChoices(tegami, grade, seededRng(s))
      check(c, 'がみ')
      expect(c).not.toContain('かみ')
    }
  })

  it('候補が足りなくてもフィラーで4つそろう', () => {
    const grade = [k('生', ['い.きる', 'い.かす'])]
    const ikiru: Example = { ...ex('生', 'い'), okurigana: 'きる' }
    for (let s = 1; s <= 30; s++) check(makeReadingChoices(ikiru, grade, seededRng(s)), 'い')
  })

  it('同じシードなら同じ結果', () => {
    const grade = [k('山', ['やま', 'さん']), k('川', ['かわ', 'せん']), k('日', ['ひ', 'にち'])]
    const a = makeReadingChoices(ex('山', 'やま'), grade, seededRng(7))
    const b = makeReadingChoices(ex('山', 'やま'), grade, seededRng(7))
    expect(a).toEqual(b)
  })
})