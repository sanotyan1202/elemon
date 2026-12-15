import { describe, expect, it } from 'vitest'
import {
  CLEAR_BONUS,
  EVOLUTION_LEVELS,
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

  it('evolves at Lv.10 and Lv.25 and stops at the last form of the creature', () => {
    expect(EVOLUTION_LEVELS).toEqual([1, 10, 25])
    // Lv.10 は経験値 900、Lv.25 は 2400
    expect(formOf(3, 899)).toBe(1)
    expect(formOf(3, 900)).toBe(2)
    expect(formOf(3, 2399)).toBe(2)
    expect(formOf(3, 2400)).toBe(3)
    expect(formOf(3, 99999)).toBe(3)
    expect(formOf(2, 899)).toBe(1)
    expect(formOf(2, 900)).toBe(2)
    expect(formOf(2, 99999)).toBe(2)
    expect(formOf(1, 99999)).toBe(1)
  })

  it('growthProgress gives the exp left to the next form and null at the last form', () => {
    const p = growthProgress(3, 500)
    expect(p).toMatchObject({ form: 1, level: 6, toNextForm: 400 })
    expect(p.ratio).toBeCloseTo(500 / 900, 5)
    expect(growthProgress(3, 900)).toMatchObject({ form: 2, toNextForm: 1500, ratio: 0 })
    expect(growthProgress(3, 2400)).toMatchObject({ form: 3, toNextForm: null, ratio: 1 })
    expect(growthProgress(2, 900)).toMatchObject({ form: 2, toNextForm: null, ratio: 1 })
    expect(growthProgress(2, 500)).toMatchObject({ form: 1, toNextForm: 400 })
    expect(growthProgress(1, 0)).toMatchObject({ form: 1, level: 1, toNextForm: null, ratio: 1 })
    expect(growthProgress(1, 99999)).toMatchObject({ form: 1, toNextForm: null, ratio: 1 })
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
