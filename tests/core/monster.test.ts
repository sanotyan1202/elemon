import { describe, it, expect } from 'vitest'
import {
  battleOutcome,
  enemyHp,
  enemyLevel,
  HEAL_HP,
  hitsToDefeat,
  hitsToFaint,
  playerHp,
  PLAYER_HP_PER_HIT,
} from '../../src/core/monster'

describe('enemy level', () => {
  it('goes evenly from the first stage to the last stage of each grade', () => {
    expect(enemyLevel(1, 0, 8)).toBe(1)
    expect(enemyLevel(1, 3, 8)).toBe(4)
    expect(enemyLevel(1, 7, 8)).toBe(8)
    expect(enemyLevel(2, 0, 16)).toBe(10)
    expect(enemyLevel(2, 15, 16)).toBe(25)
    expect(enemyLevel(3, 0, 20)).toBe(25)
    expect(enemyLevel(3, 19, 20)).toBe(44)
    expect(enemyLevel(4, 0, 20)).toBe(45)
    expect(enemyLevel(4, 19, 20)).toBe(64)
    // 字数が ちがっても 最初と最後は 表のとおり、あいだは まるめる
    expect(enemyLevel(1, 0, 2)).toBe(1)
    expect(enemyLevel(1, 1, 2)).toBe(8)
    expect(enemyLevel(2, 1, 4)).toBe(15)
  })
  it('uses the boss level of the grade', () => {
    expect(enemyLevel(1, 'boss', 8)).toBe(10)
    expect(enemyLevel(2, 'boss', 16)).toBe(28)
    expect(enemyLevel(3, 'boss', 20)).toBe(48)
    expect(enemyLevel(4, 'boss', 20)).toBe(68)
  })
  it('treats a single stage as the first stage and clamps out-of-range indexes', () => {
    expect(enemyLevel(2, 0, 1)).toBe(10)
    expect(enemyLevel(1, -3, 8)).toBe(1)
    expect(enemyLevel(1, 99, 8)).toBe(8)
  })
  it('has provisional levels for grades 5 and 6 that continue the table', () => {
    expect(enemyLevel(5, 0, 20)).toBeGreaterThan(enemyLevel(4, 'boss', 20))
    expect(enemyLevel(5, 'boss', 20)).toBeGreaterThan(enemyLevel(5, 19, 20))
    expect(enemyLevel(6, 0, 20)).toBeGreaterThan(enemyLevel(5, 'boss', 20))
    expect(enemyLevel(6, 'boss', 20)).toBeGreaterThan(enemyLevel(6, 19, 20))
  })
})

describe('player toughness', () => {
  it('is 5 when the levels are the same and moves by one every 3 levels', () => {
    expect(hitsToFaint(10, 10)).toBe(5)
    expect(hitsToFaint(11, 10)).toBe(5)
    expect(hitsToFaint(12, 10)).toBe(6)
    expect(hitsToFaint(9, 10)).toBe(5)
    expect(hitsToFaint(8, 10)).toBe(4)
    expect(hitsToFaint(1, 8)).toBe(3)
  })
  it('is at most 8 and at least 1', () => {
    expect(hitsToFaint(17, 10)).toBe(7)
    expect(hitsToFaint(18, 10)).toBe(8)
    expect(hitsToFaint(100, 1)).toBe(8)
    expect(hitsToFaint(1, 12)).toBe(1)
    expect(hitsToFaint(1, 13)).toBe(1)
    expect(hitsToFaint(1, 68)).toBe(1)
    expect(hitsToFaint(3, 12)).toBe(2)
  })
  it('player HP goes down by one share per wrong answer and never below 0', () => {
    expect(playerHp(0, 5)).toBe(1)
    expect(playerHp(2, 5)).toBeCloseTo(0.6)
    expect(playerHp(5, 5)).toBe(0)
    expect(playerHp(7, 5)).toBe(0)
    expect(playerHp(0, 0)).toBe(0)
    expect(PLAYER_HP_PER_HIT).toBe(10)
  })
})

describe('hits to defeat a stage enemy', () => {
  it('is 8, 7 when 5+ levels above the enemy, 6 when 10+ above', () => {
    expect(hitsToDefeat(1, 1)).toBe(8)
    expect(hitsToDefeat(1, 8)).toBe(8)
    expect(hitsToDefeat(5, 1)).toBe(8)
    expect(hitsToDefeat(6, 1)).toBe(7)
    expect(hitsToDefeat(10, 1)).toBe(7)
    expect(hitsToDefeat(11, 1)).toBe(6)
    expect(hitsToDefeat(99, 1)).toBe(6)
  })
  it('heals one hit of HP', () => {
    expect(HEAL_HP).toBe(PLAYER_HP_PER_HIT)
  })
})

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
