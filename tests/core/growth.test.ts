import { describe, expect, it } from 'vitest'
import {
  CLEAR_BONUS,
  EVOLUTION_LEVELS,
  EXP_PER_CORRECT,
  bossBonus,
  catchChance,
  duplicateBonus,
  expPerCorrect,
  formOf,
  growthProgress,
  levelOfExp,
  levelProgress,
  practiceCleared,
  practiceExp,
  practiceKanjiExp,
  practiceNeed,
  repeatExp,
  rollCatch,
  rollShiny,
  SHINY_CHANCE,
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

  it('levelProgress shows the way to the next level (every 100 exp)', () => {
    expect(levelProgress(0)).toEqual({ level: 1, toNextLevel: 100, ratio: 0 })
    expect(levelProgress(1400)).toEqual({ level: 15, toNextLevel: 100, ratio: 0 })
    expect(levelProgress(1475)).toEqual({ level: 15, toNextLevel: 25, ratio: 0.75 })
    expect(levelProgress(99)).toEqual({ level: 1, toNextLevel: 1, ratio: 0.99 })
  })

  it('catch chance: stage 100% minus 30% per miss, boss 25%, 0 when not defeated', () => {
    expect(catchChance('stage', { defeated: true, misses: 0 })).toBe(1)
    expect(catchChance('stage', { defeated: true, misses: 1 })).toBe(0.7)
    expect(catchChance('stage', { defeated: true, misses: 2 })).toBe(0.4)
    expect(catchChance('stage', { defeated: true, misses: 3 })).toBe(0.1)
    expect(catchChance('stage', { defeated: true, misses: 4 })).toBe(0)
    expect(catchChance('stage', { defeated: true, misses: 9 })).toBe(0)
    expect(catchChance('stage', { defeated: false, misses: 0 })).toBe(0)
    expect(catchChance('boss', { defeated: true, misses: 0 })).toBe(0.25)
    expect(catchChance('boss', { defeated: false, misses: 1 })).toBe(0)
  })

  it('writing battles give 1.2x exp per correct answer (rounded up)', () => {
    expect(expPerCorrect(1, 'read')).toBe(5)
    expect(expPerCorrect(1, 'write')).toBe(6)
    expect(expPerCorrect(2, 'write')).toBe(12)
    expect(expPerCorrect(4, 'write')).toBe(42)
    expect(expPerCorrect(5, 'write')).toBe(66)
    expect(expPerCorrect(6, 'read')).toBe(80)
    expect(expPerCorrect(6, 'write')).toBe(96)
  })

  it('practiceKanjiExp is ceil(per-correct exp / 2) for a success, 0 otherwise', () => {
    expect(practiceKanjiExp(1, true)).toBe(3)
    expect(practiceKanjiExp(4, true)).toBe(18)
    expect(practiceKanjiExp(6, false)).toBe(0)
  })

  it('practiceCleared needs ceil(chars * 0.8) successes', () => {
    expect(practiceCleared(8, 10)).toBe(true)
    expect(practiceCleared(7, 10)).toBe(false)
    expect(practiceCleared(10, 12)).toBe(true)
    expect(practiceCleared(9, 12)).toBe(false)
    expect(practiceCleared(0, 0)).toBe(false)
    expect(practiceNeed(10)).toBe(8)
    expect(practiceNeed(12)).toBe(10)
    expect(practiceNeed(5)).toBe(4)
  })

  it('practiceExp = successes * ceil(per-correct / 2)', () => {
    expect(practiceExp(1, 8)).toBe(8 * 3)
    expect(practiceExp(2, 10)).toBe(50)
    expect(practiceExp(6, 5)).toBe(200)
    expect(practiceExp(3, 0)).toBe(0)
  })

  it('repeatExp is 10% rounded up, at least 1', () => {
    expect(repeatExp(100)).toBe(10)
    expect(repeatExp(24)).toBe(3)
    expect(repeatExp(5)).toBe(1)
    expect(repeatExp(1)).toBe(1)
    expect(repeatExp(0)).toBe(1)
  })

  it('shiny: 10% chance, s1 / s2 evenly', () => {
    expect(SHINY_CHANCE).toBe(0.1)
    expect(rollShiny(() => 0.5)).toBeNull()
    expect(rollShiny(() => 0.1)).toBeNull()
    expect(rollShiny(() => 0.0)).toBe('s1')
    expect(rollShiny(() => 0.049)).toBe('s1')
    expect(rollShiny(() => 0.05)).toBe('s2')
    expect(rollShiny(() => 0.099)).toBe('s2')
  })

  it('rollCatch uses the rng', () => {
    expect(rollCatch(0.5, () => 0.49)).toBe(true)
    expect(rollCatch(0.5, () => 0.5)).toBe(false)
    expect(rollCatch(0, () => 0)).toBe(false)
    expect(rollCatch(1, () => 0.999)).toBe(true)
  })
})
