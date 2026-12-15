import { describe, expect, it } from 'vitest'
import {
  CLEAR_BONUS,
  EXP_PER_CORRECT,
  bossBonus,
  catchChance,
  duplicateBonus,
  formOf,
  growthProgress,
  levelOfExp,
  rollCatch,
} from '../../src/core/growth'

describe('growth', () => {
  it('has the exp tables', () => {
    expect(Object.values(EXP_PER_CORRECT)).toEqual([5, 10, 20, 35, 55, 80])
    expect(Object.values(CLEAR_BONUS)).toEqual([50, 100, 200, 350, 550, 800])
    expect(bossBonus(1)).toBe(250)
    expect(bossBonus(6)).toBe(4000)
    expect(duplicateBonus(3)).toBe(200)
  })

  it('levels up every 100 exp without a cap', () => {
    expect(levelOfExp(0)).toBe(1)
    expect(levelOfExp(99)).toBe(1)
    expect(levelOfExp(100)).toBe(2)
    expect(levelOfExp(27680)).toBe(277)
  })

  it('evolves starters at Lv.10/25/45/70 and caught monsters at Lv.10/25', () => {
    // Lv.10 は経験値 900
    expect(formOf('starter', 899)).toBe(1)
    expect(formOf('starter', 900)).toBe(2)
    expect(formOf('starter', 2399)).toBe(2)
    expect(formOf('starter', 2400)).toBe(3)
    expect(formOf('starter', 4400)).toBe(4)
    expect(formOf('starter', 6900)).toBe(5)
    expect(formOf('starter', 99999)).toBe(5)
    for (const kind of ['enemy', 'boss'] as const) {
      expect(formOf(kind, 899)).toBe(1)
      expect(formOf(kind, 900)).toBe(2)
      expect(formOf(kind, 2400)).toBe(3)
      expect(formOf(kind, 99999)).toBe(3)
    }
  })

  it('growthProgress gives the exp left to the next form and null at the last form', () => {
    const p = growthProgress('starter', 500)
    expect(p).toMatchObject({ form: 1, level: 6, toNextForm: 400 })
    expect(p.ratio).toBeCloseTo(500 / 900, 5)
    expect(growthProgress('starter', 900)).toMatchObject({ form: 2, toNextForm: 1500, ratio: 0 })
    expect(growthProgress('starter', 7000)).toMatchObject({ form: 5, toNextForm: null, ratio: 1 })
    expect(growthProgress('enemy', 2400)).toMatchObject({ form: 3, toNextForm: null, ratio: 1 })
  })

  it('catch chance is 50% for a perfect stage test, 25% for a boss, 10–50% for grade tests by correct answers and 0 when the enemy flees', () => {
    expect(catchChance('stage', 10, 10)).toBe(0.5)
    expect(catchChance('stage', 9, 10)).toBe(0)
    expect(catchChance('boss', 20, 20)).toBe(0.25)
    expect(catchChance('boss', 19, 20)).toBe(0)
    expect(catchChance('grade', 5, 10)).toBe(0)
    expect(catchChance('grade', 6, 10)).toBeCloseTo(0.1)
    expect(catchChance('grade', 8, 10)).toBeCloseTo(0.3)
    expect(catchChance('grade', 10, 10)).toBeCloseTo(0.5)
  })

  it('rollCatch uses the rng', () => {
    expect(rollCatch(0.5, () => 0.49)).toBe(true)
    expect(rollCatch(0.5, () => 0.5)).toBe(false)
    expect(rollCatch(0, () => 0)).toBe(false)
    expect(rollCatch(1, () => 0.999)).toBe(true)
  })
})
