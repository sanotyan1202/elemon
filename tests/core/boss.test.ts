import { describe, expect, it } from 'vitest'
import { pickBossQuestions } from '../../src/core/boss'
import { seededRng } from '../../src/core/random'
import type { QuestionType } from '../../src/core/types'
import type { QuestionStat } from '../../src/core/weakness'

const CHARS = ['あ', 'い', 'う', 'え', 'お', 'か', 'き', 'く', 'け', 'こ', 'さ', 'し']

let seq = 0
const stat = (char: string, type: QuestionType, wrong: number, weakness = wrong): QuestionStat => ({
  id: `${char}-${seq++}:${type}`,
  char,
  type,
  wrong,
  right: 0,
  weakness,
  lastCorrect: null,
  lastAt: null,
})

const charsOf = (picked: { char: string }[]) => picked.map((p) => p.char)

describe('pickBossQuestions', () => {
  it('picks the kanji with the most wrong answers first', () => {
    const stats = [
      stat('う', 'read', 5),
      stat('あ', 'read', 2),
      stat('あ', 'write', 1),
      stat('こ', 'write', 1),
      // 別の例文の同じ字は合計する
      stat('き', 'read', 2),
      stat('き', 'read', 2),
      // この学年でない字は数えない
      stat('ん', 'read', 9),
    ]
    const picked = pickBossQuestions(CHARS, stats, 4, seededRng(1))
    expect(charsOf(picked)).toEqual(['う', 'き', 'あ', 'こ'])
  })

  it('breaks ties by weakness and fills up to ten with the rest at random', () => {
    const stats = [stat('い', 'read', 2, 1), stat('え', 'read', 2, 4), stat('さ', 'write', 3, 0)]
    const seen = new Set<string>()
    for (let seed = 0; seed < 20; seed++) {
      const picked = charsOf(pickBossQuestions(CHARS, stats, 10, seededRng(seed)))
      expect(picked).toHaveLength(10)
      expect(new Set(picked).size).toBe(10)
      expect(picked.slice(0, 3)).toEqual(['さ', 'え', 'い'])
      picked.forEach((c) => expect(CHARS).toContain(c))
      seen.add(picked.slice(3).join(''))
    }
    expect(seen.size).toBeGreaterThan(1)
  })

  it('chooses read or write by which has more wrong answers', () => {
    const stats = [stat('あ', 'read', 3), stat('あ', 'write', 1), stat('い', 'write', 2), stat('う', 'read', 1), stat('う', 'write', 1)]
    const typesOfU = new Set<QuestionType>()
    for (let seed = 0; seed < 30; seed++) {
      const picked = pickBossQuestions(['あ', 'い', 'う'], stats, 3, seededRng(seed))
      expect(picked.find((p) => p.char === 'あ')!.type).toBe('read')
      expect(picked.find((p) => p.char === 'い')!.type).toBe('write')
      typesOfU.add(picked.find((p) => p.char === 'う')!.type)
    }
    // 同数ならランダム
    expect([...typesOfU].sort()).toEqual(['read', 'write'])
  })

  it('works with no wrong answers at all', () => {
    const orders = new Set<string>()
    const types = new Set<QuestionType>()
    for (let seed = 0; seed < 10; seed++) {
      const picked = pickBossQuestions(CHARS, [], 10, seededRng(seed))
      expect(picked).toHaveLength(10)
      expect(new Set(charsOf(picked)).size).toBe(10)
      orders.add(charsOf(picked).join(''))
      picked.forEach((p) => types.add(p.type))
    }
    expect(orders.size).toBeGreaterThan(1)
    expect([...types].sort()).toEqual(['read', 'write'])
    // 字が足りなければ、ある字だけ
    expect(pickBossQuestions(['あ', 'い', 'あ'], [], 10, seededRng(1))).toHaveLength(2)
  })
})
