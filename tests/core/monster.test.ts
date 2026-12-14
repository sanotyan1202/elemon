import { describe, it, expect } from 'vitest'
import { battleOutcome, enemyHp, learnedChars, levelOf, stageOf } from '../../src/core/monster'
import { emptyStat } from '../../src/core/weakness'

describe('monster math', () => {
  it('counts a kanji only when its latest read and latest write answers are both correct', () => {
    const s = (id: string, char: string, type: 'read' | 'write', lastCorrect: boolean, lastAt: number) =>
      ({ ...emptyStat(id, char, type), lastCorrect, lastAt })
    const stats = [
      s('a:read', '山', 'read', true, 1), s('a:write', '山', 'write', true, 2),
      s('b:read', '川', 'read', true, 1), s('c:read', '川', 'read', false, 5),
      s('b:write', '川', 'write', true, 3),
      s('d:read', '口', 'read', true, 1),
      s('e:read', '目', 'read', false, 1), s('f:read', '目', 'read', true, 9), s('e:write', '目', 'write', true, 4),
    ]
    expect([...learnedChars(stats)].sort()).toEqual(['山', '目'].sort())
  })
  it('ignores records that were never answered', () => {
    const stats = [emptyStat('a:read', '山', 'read'), emptyStat('a:write', '山', 'write')]
    expect(learnedChars(stats).size).toBe(0)
  })
  it('levels up every 10 learned kanji and caps at 103', () => {
    expect([0, 9, 10, 79, 1026, 2000, -5, NaN].map(levelOf)).toEqual([1, 1, 2, 8, 103, 103, 1, 1])
  })
  it('grows through 5 stages at 80, 240, 440 and 700', () => {
    expect([0, 79, 80, 239, 240, 439, 440, 699, 700, 1026].map(stageOf)).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5])
  })
  it('defeats the enemy at 6 correct answers and never shows negative HP', () => {
    expect(enemyHp(0)).toBe(1)
    expect(enemyHp(3)).toBeCloseTo(0.5)
    expect(enemyHp(6)).toBe(0)
    expect(enemyHp(9)).toBe(0)
    expect(battleOutcome(5)).toBe('flee')
    expect(battleOutcome(6)).toBe('win')
  })
})
