import { describe, it, expect } from 'vitest'
import { battleOutcome, enemyHp } from '../../src/core/monster'

describe('monster math', () => {
  it('defeats the enemy at the given hits and never shows negative HP', () => {
    expect(enemyHp(0, 6)).toBe(1)
    expect(enemyHp(3, 6)).toBeCloseTo(0.5)
    expect(enemyHp(6, 6)).toBe(0)
    expect(enemyHp(9, 6)).toBe(0)
    expect(battleOutcome(5, 6)).toBe('flee')
    expect(battleOutcome(6, 6)).toBe('win')
  })
  it('uses the given number of hits (stage tests: one per question)', () => {
    expect(enemyHp(1, 10)).toBeCloseTo(0.9)
    expect(enemyHp(12, 13)).toBeGreaterThan(0)
    expect(battleOutcome(12, 13)).toBe('flee')
    expect(battleOutcome(13, 13)).toBe('win')
  })
})
