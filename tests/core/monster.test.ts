import { describe, it, expect } from 'vitest'
import {
  battleNumbers,
  battleOutcome,
  ENEMY_POWER,
  enemyDamage,
  enemyHp,
  enemyLevel,
  FAINT_MAX,
  FAINT_MIN,
  HITS_MAX,
  HITS_MIN,
  HEAL_UNITS,
  healSize,
  HIT_UNITS,
  hitSize,
  shownHp,
  shownStats,
  STAT_GROWTH,
  statsAt,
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

describe('attack and HP', () => {
  const avg = { atk: 10, hp: 100 }
  it('grows by STAT_GROWTH per level from the Lv.1 values', () => {
    expect(statsAt(avg, 1)).toEqual(avg)
    expect(shownStats(statsAt(avg, 2))).toEqual({ atk: 10, hp: 104 })
    expect(shownStats(statsAt(avg, 11))).toEqual({ atk: 15, hp: 148 })
    expect(statsAt(avg, 0)).toEqual(avg)
    expect(shownStats({ atk: 0.2, hp: 0.4 })).toEqual({ atk: 1, hp: 1 })
    expect(STAT_GROWTH).toBe(1.04)
  })

  it('equal level, average species: 10 correct to defeat, 4 misses survivable', () => {
    for (const lv of [1, 10, 45, 68]) {
      expect(battleNumbers(statsAt(avg, lv), statsAt(avg, lv))).toEqual({ hits: 10, toFaint: 4 })
    }
    expect(enemyDamage(avg)).toBe(25)
    expect(ENEMY_POWER).toBe(2.5)
  })

  it('a stronger companion needs fewer correct answers and survives more misses (clamped 7-15 / 1-7)', () => {
    const at = (p: number, e: number) => battleNumbers(statsAt(avg, p), statsAt(avg, e))
    expect(at(6, 1)).toEqual({ hits: 9, toFaint: 5 })
    expect(at(11, 1)).toEqual({ hits: 7, toFaint: 6 })
    expect(at(40, 1)).toEqual({ hits: HITS_MIN, toFaint: FAINT_MAX })
    expect(at(1, 6)).toEqual({ hits: 13, toFaint: 4 })
    expect(at(1, 8)).toEqual({ hits: HITS_MAX, toFaint: 4 })
    expect(at(1, 30)).toEqual({ hits: HITS_MAX, toFaint: FAINT_MIN })
    expect(at(1, 68)).toEqual({ hits: HITS_MAX, toFaint: FAINT_MIN })
    expect([HITS_MIN, HITS_MAX, FAINT_MIN, FAINT_MAX]).toEqual([7, 13, 3, 7])
  })

  it('bosses with higher stats need more correct answers', () => {
    const boss = { atk: 12, hp: 130 }
    expect(battleNumbers(statsAt(avg, 10), statsAt(boss, 10))).toEqual({ hits: 13, toFaint: 4 })
  })

  it('shown HP follows the bar and one hit is max / hits', () => {
    expect(shownHp(100, 0, 4)).toBe(100)
    expect(shownHp(100, 1, 4)).toBe(75)
    expect(shownHp(100, 1, 3)).toBe(67)
    expect(shownHp(100, 3, 3)).toBe(0)
    expect(shownHp(100, 5, 3)).toBe(0)
    expect(shownHp(100, -1, 3)).toBe(100)
    expect(shownHp(100, 0, 0)).toBe(0)
    expect(hitSize(100, 4)).toBe(25)
    expect(hitSize(100, 3)).toBe(33)
    expect(hitSize(100, 0)).toBe(0)
    // 半分の こうげきぶんも 見せられる
    expect(shownHp(100, 0.5, 4)).toBe(88)
  })

  it('a heal is half an enemy hit (two heals undo one miss)', () => {
    expect([HIT_UNITS, HEAL_UNITS]).toEqual([2, 1])
    expect(healSize(100, 4)).toBe(13)
    expect(healSize(105, 5)).toBe(11)
    expect(healSize(10, 7)).toBe(1)
    expect(healSize(100, 0)).toBe(0)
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
