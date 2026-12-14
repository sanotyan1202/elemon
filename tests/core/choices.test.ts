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

  it('送り仮名あり: 正解は「あがる」ちょうど1つで「あ」単独は出ない', () => {
    const ue: Example = {
      id: 'u1',
      char: '上',
      segments: [{ t: '上', r: 'あ', target: true }, { t: 'がる' }],
      targetReading: 'あ',
      okurigana: 'がる',
    }
    const grade = [k('上', ['うえ', 'あ.がる', 'のぼ.る', 'ジョウ']), k('下', ['した', 'さ.がる', 'くだ.る'])]
    for (let s = 1; s <= 30; s++) {
      const c = makeReadingChoices(ue, grade, seededRng(s))
      check(c, 'あがる')
      expect(c).not.toContain('あ')
      expect(c.every((x) => !x.includes('.'))).toBe(true)
    }
  })

  it('読みに「.」があっても同じ字の別読みは「.」なしで出る', () => {
    const grade = [k('登', ['のぼ.る', 'と']), k('川', ['かわ', 'せん'])]
    const ex2: Example = { ...ex('登', 'と'), targetReading: 'と' }
    const seen = new Set<string>()
    for (let s = 1; s <= 20; s++) makeReadingChoices(ex2, grade, seededRng(s)).forEach((x) => seen.add(x))
    expect(seen.has('のぼる')).toBe(true)
    expect(seen.has('のぼ.る')).toBe(false)
  })

  it('同じ漢字の別読みが正解の語尾違い（いき / いきる）なら選択肢に出さない', () => {
    const ikiru: Example = {
      id: 'i1',
      char: '生',
      segments: [{ t: '生', r: 'い', target: true }, { t: 'きて' }],
      targetReading: 'い',
      okurigana: 'き',
    }
    const grade = [k('生', ['い.きる', 'い.かす', 'う.まれる', 'セイ']), k('川', ['かわ', 'せん'])]
    // 「いき」を作る例: 正解 いき、いきる は出ない
    for (let s = 1; s <= 30; s++) {
      const c = makeReadingChoices(ikiru, grade, seededRng(s))
      check(c, 'いき')
      expect(c).not.toContain('いきる')
    }
  })

  it('他の漢字の読みでも正解と前方一致するものは出さない', () => {
    const grade = [k('山', ['やま']), k('矢', ['や']), k('谷', ['やまと']), k('川', ['かわ']), k('日', ['ひ']), k('月', ['つき'])]
    for (let s = 1; s <= 30; s++) {
      const c = makeReadingChoices(ex('山', 'やま'), grade, seededRng(s))
      check(c, 'やま')
      expect(c).not.toContain('や')
      expect(c).not.toContain('やまと')
    }
  })

  it('前方一致を除いてもフィラーで4つそろう', () => {
    const grade = [k('生', ['い.きる', 'い.かす'])]
    const ikiru: Example = { ...ex('生', 'い'), segments: [{ t: '生', r: 'いき', target: true }], targetReading: 'いき' }
    for (let s = 1; s <= 30; s++) {
      const c = makeReadingChoices(ikiru, grade, seededRng(s))
      check(c, 'いき')
      expect(c).not.toContain('いきる')
      expect(c).not.toContain('い')
    }
  })

  it('同じシードなら同じ結果', () => {
    const grade = [k('山', ['やま', 'さん']), k('川', ['かわ', 'せん']), k('日', ['ひ', 'にち'])]
    const a = makeReadingChoices(ex('山', 'やま'), grade, seededRng(7))
    const b = makeReadingChoices(ex('山', 'やま'), grade, seededRng(7))
    expect(a).toEqual(b)
  })
})
