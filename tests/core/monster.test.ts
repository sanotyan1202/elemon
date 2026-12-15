import { describe, it, expect } from 'vitest'
import { battleOutcome, enemyHp, GRADE_TEST_HITS } from '../../src/core/monster'

describe('monster math', () => {
  it('defeats the enemy at 6 correct answers in grade tests and never shows negative HP', () => {
    expect(enemyHp(0, GRADE_TEST_HITS)).toBe(1)
    expect(enemyHp(3, GRADE_TEST_HITS)).toBeCloseTo(0.5)
    expect(enemyHp(6, GRADE_TEST_HITS)).toBe(0)
    expect(enemyHp(9, GRADE_TEST_HITS)).toBe(0)
    expect(battleOutcome(5, GRADE_TEST_HITS)).toBe('flee')
    expect(battleOutcome(6, GRADE_TEST_HITS)).toBe('win')
  })
  it('uses the given number of hits (stage tests: one per question)', () => {
    expect(enemyHp(1, 10)).toBeCloseTo(0.9)
    expect(enemyHp(12, 13)).toBeGreaterThan(0)
    expect(battleOutcome(12, 13)).toBe('flee')
    expect(battleOutcome(13, 13)).toBe('win')
  })
})
