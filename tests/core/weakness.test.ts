import { describe, it, expect } from 'vitest'
import { applyAnswer, emptyStat, pickOnePerChar, pickQuestions, weightOf, type Candidate, type QuestionStat } from '../../src/core/weakness'
import { seededRng } from '../../src/core/random'

describe('applyAnswer', () => {
  it('wrong answer raises weakness by 1', () => {
    const s = applyAnswer(emptyStat('a:read', '山', 'read'), false, 100)
    expect(s.wrong).toBe(1)
    expect(s.weakness).toBe(1)
    expect(s.lastCorrect).toBe(false)
    expect(s.lastAt).toBe(100)
  })
  it('right answer lowers weakness by 0.5', () => {
    const s = applyAnswer({ ...emptyStat('a:read', '山', 'read'), weakness: 2 }, true, 5)
    expect(s.right).toBe(1)
    expect(s.weakness).toBe(1.5)
    expect(s.lastCorrect).toBe(true)
  })
  it('weakness never goes negative', () => {
    const s = applyAnswer({ ...emptyStat('a:read', '山', 'read'), weakness: 0.3 }, true, 5)
    expect(s.weakness).toBe(0)
  })
})

describe('weightOf', () => {
  it('is 1 for undefined', () => expect(weightOf(undefined)).toBe(1))
  it('clamps negative weakness to weight 1', () => expect(weightOf({ ...emptyStat('a', 'x', 'read'), weakness: -3 })).toBe(1))
  it('treats NaN weakness as weight 1', () => expect(weightOf({ ...emptyStat('a', 'x', 'read'), weakness: NaN })).toBe(1))
  it('is 7 for weakness 2', () => expect(weightOf({ ...emptyStat('a', 'x', 'read'), weakness: 2 })).toBe(7))
})

describe('pickQuestions', () => {
  const chars = '一二三四五六七八九十'.split('')
  const cands: Candidate[] = chars.flatMap((c, i) => [
    { id: `e${i}a:read`, char: c },
    { id: `e${i}b:read`, char: c },
  ])
  it('picks n with distinct chars', () => {
    const r = pickQuestions(cands, new Map(), 10, seededRng(1))
    expect(r).toHaveLength(10)
    expect(new Set(r.map((c) => c.char)).size).toBe(10)
  })
  it('returns only as many as distinct chars', () => {
    const three = cands.filter((c) => '一二三'.includes(c.char))
    expect(pickQuestions(three, new Map(), 10, seededRng(2))).toHaveLength(3)
  })
  it('favors weak questions', () => {
    const cs: Candidate[] = 'ABCDEFGHIJ'.split('').map((c) => ({ id: c, char: c }))
    const stats = new Map<string, QuestionStat>([['A', { ...emptyStat('A', 'A', 'read'), weakness: 3 }]])
    const rng = seededRng(42)
    let a = 0
    for (let i = 0; i < 2000; i++) if (pickQuestions(cs, stats, 1, rng)[0].id === 'A') a++
    const ratio = a / 2000
    expect(ratio).toBeGreaterThan(0.45)
    expect(ratio).toBeLessThan(0.65)
  })
})

describe('pickOnePerChar', () => {
  const cands: Candidate[] = 'ABCDE'.split('').flatMap((c) => [
    { id: `${c}1`, char: c },
    { id: `${c}2`, char: c },
  ])
  it('picks exactly one candidate per char and skips chars without candidates', () => {
    const r = pickOnePerChar(cands, new Map(), ['A', 'B', 'C', 'D', 'E', 'Z'], seededRng(3))
    expect(r.map((c) => c.char).sort()).toEqual(['A', 'B', 'C', 'D', 'E'])
  })
  it('shuffles the order of the chars', () => {
    const orders = new Set<string>()
    for (let seed = 0; seed < 20; seed++) orders.add(pickOnePerChar(cands, new Map(), 'ABCDE'.split(''), seededRng(seed)).map((c) => c.char).join(''))
    expect(orders.size).toBeGreaterThan(5)
  })
  it('favors the weak example of a char', () => {
    const stats = new Map<string, QuestionStat>([['A2', { ...emptyStat('A2', 'A', 'read'), weakness: 3 }]])
    const rng = seededRng(9)
    let weak = 0
    for (let i = 0; i < 1000; i++) if (pickOnePerChar(cands, stats, ['A'], rng)[0].id === 'A2') weak++
    expect(weak / 1000).toBeGreaterThan(0.6)
  })
})
