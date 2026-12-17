import { describe, expect, it } from 'vitest'
import {
  CLEAR_BONUS,
  DEFAULT_EVOLVE_AT,
  EXP_PER_CORRECT,
  bossBonus,
  catchChance,
  correctExp,
  duplicateBonus,
  evolutionLevels,
  expPerCorrect,
  formOf,
  growthProgress,
  levelOfExp,
  levelProgress,
  repeatExp,
  battleExp,
  levelExpRate,
  rollCatch,
  rollShiny,
  SHINY_CHANCE,
} from '../../src/core/growth'

// evolveAt の ない子（すがたの数だけ ちがう）
const c3 = { forms: ['a', 'b', 'c'] }
const c2 = { forms: ['a', 'b'] }
const c1 = { forms: ['a'] }

describe('growth', () => {
  it('has the exp tables', () => {
    expect(Object.values(EXP_PER_CORRECT)).toEqual([5, 8, 12, 16, 20, 25])
    expect(Object.values(CLEAR_BONUS)).toEqual([50, 80, 120, 160, 200, 250])
    expect(bossBonus(1)).toBe(250)
    expect(bossBonus(6)).toBe(1250)
    expect(duplicateBonus(3)).toBe(120)
  })

  it('levels up every 100 exp without a cap', () => {
    expect(levelOfExp(0)).toBe(1)
    expect(levelOfExp(99)).toBe(1)
    expect(levelOfExp(100)).toBe(2)
    expect(levelOfExp(27680)).toBe(277)
  })

  it('without evolveAt: 3 forms evolve at Lv.10 / Lv.25, 2 forms late at Lv.25, and stop at the last form', () => {
    expect(DEFAULT_EVOLVE_AT).toEqual({ 1: [], 2: [25], 3: [10, 25] })
    expect(evolutionLevels(c3)).toEqual([1, 10, 25])
    expect(evolutionLevels(c2)).toEqual([1, 25])
    expect(evolutionLevels(c1)).toEqual([1])
    // Lv.10 は経験値 900、Lv.25 は 2400
    expect(formOf(c3, 899)).toBe(1)
    expect(formOf(c3, 900)).toBe(2)
    expect(formOf(c3, 2399)).toBe(2)
    expect(formOf(c3, 2400)).toBe(3)
    expect(formOf(c3, 99999)).toBe(3)
    expect(formOf(c2, 900)).toBe(1)
    expect(formOf(c2, 2399)).toBe(1)
    expect(formOf(c2, 2400)).toBe(2)
    expect(formOf(c2, 99999)).toBe(2)
    expect(formOf(c1, 99999)).toBe(1)
  })

  it('uses the creature own evolveAt (and ignores one of the wrong length)', () => {
    const own3 = { forms: ['a', 'b', 'c'], evolveAt: [8, 24] }
    expect(evolutionLevels(own3)).toEqual([1, 8, 24])
    // Lv.8 は 700、Lv.24 は 2300
    expect(formOf(own3, 699)).toBe(1)
    expect(formOf(own3, 700)).toBe(2)
    expect(formOf(own3, 2299)).toBe(2)
    expect(formOf(own3, 2300)).toBe(3)
    const own2 = { forms: ['a', 'b'], evolveAt: [30] }
    expect(formOf(own2, 2799)).toBe(1)
    expect(formOf(own2, 2900)).toBe(2)
    expect(evolutionLevels({ forms: ['a', 'b'], evolveAt: [12, 30] })).toEqual([1, 25])
  })

  it('growthProgress gives the exp left to the next form and null at the last form', () => {
    const p = growthProgress(c3, 500)
    expect(p).toMatchObject({ form: 1, level: 6, toNextForm: 400 })
    expect(p.ratio).toBeCloseTo(500 / 900, 5)
    expect(growthProgress(c3, 900)).toMatchObject({ form: 2, toNextForm: 1500, ratio: 0 })
    expect(growthProgress(c3, 2400)).toMatchObject({ form: 3, toNextForm: null, ratio: 1 })
    expect(growthProgress(c2, 2400)).toMatchObject({ form: 2, toNextForm: null, ratio: 1 })
    expect(growthProgress(c2, 500)).toMatchObject({ form: 1, toNextForm: 1900 })
    expect(growthProgress({ forms: ['a', 'b'], evolveAt: [20] }, 500)).toMatchObject({ form: 1, toNextForm: 1400 })
    expect(growthProgress(c1, 0)).toMatchObject({ form: 1, level: 1, toNextForm: null, ratio: 1 })
    expect(growthProgress(c1, 99999)).toMatchObject({ form: 1, toNextForm: null, ratio: 1 })
  })

  it('levelProgress shows the way to the next level (every 100 exp)', () => {
    expect(levelProgress(0)).toEqual({ level: 1, toNextLevel: 100, ratio: 0 })
    expect(levelProgress(1400)).toEqual({ level: 15, toNextLevel: 100, ratio: 0 })
    expect(levelProgress(1475)).toEqual({ level: 15, toNextLevel: 25, ratio: 0.75 })
    expect(levelProgress(99)).toEqual({ level: 1, toNextLevel: 1, ratio: 0.99 })
  })

  it('catch chance: stage 100% minus 20% per miss, boss the same as stage, 0 when not defeated', () => {
    expect(catchChance('stage', { defeated: true, misses: 0 })).toBe(1)
    expect(catchChance('stage', { defeated: true, misses: 1 })).toBe(0.8)
    expect(catchChance('stage', { defeated: true, misses: 2 })).toBe(0.6)
    expect(catchChance('stage', { defeated: true, misses: 3 })).toBe(0.4)
    expect(catchChance('stage', { defeated: true, misses: 4 })).toBe(0.2)
    expect(catchChance('stage', { defeated: true, misses: 5 })).toBe(0)
    expect(catchChance('stage', { defeated: true, misses: 9 })).toBe(0)
    expect(catchChance('stage', { defeated: false, misses: 0 })).toBe(0)
    expect(catchChance('boss', { defeated: true, misses: 0 })).toBe(1)
    expect(catchChance('boss', { defeated: true, misses: 1 })).toBe(0.8)
    expect(catchChance('boss', { defeated: true, misses: 2 })).toBe(0.6)
    expect(catchChance('boss', { defeated: true, misses: 3 })).toBe(0.4)
    expect(catchChance('boss', { defeated: true, misses: 4 })).toBe(0.2)
    expect(catchChance('boss', { defeated: true, misses: 5 })).toBe(0)
    expect(catchChance('boss', { defeated: true, misses: 7 })).toBe(0)
    expect(catchChance('boss', { defeated: false, misses: 1 })).toBe(0)
  })

  it('writing battles give 1.2x exp per correct answer (rounded up)', () => {
    expect(expPerCorrect(1, 'read')).toBe(5)
    expect(expPerCorrect(1, 'write')).toBe(6)
    expect(expPerCorrect(2, 'write')).toBe(10)
    expect(expPerCorrect(4, 'write')).toBe(20)
    expect(expPerCorrect(5, 'write')).toBe(24)
    expect(expPerCorrect(6, 'read')).toBe(25)
    expect(expPerCorrect(6, 'write')).toBe(30)
  })

  it('a mixed battle gives exp per correct answer by question type (writing 1.2x)', () => {
    expect(correctExp(1, [])).toBe(0)
    // 1年: よみ 5、かき 6
    expect(correctExp(1, ['read', 'write', 'write'])).toBe(5 + 6 + 6)
    expect(correctExp(4, ['read', 'write'])).toBe(16 + 20)
  })

  it('repeatExp is 50% rounded up, at least 1', () => {
    expect(repeatExp(100)).toBe(50)
    expect(repeatExp(24)).toBe(12)
    expect(repeatExp(55)).toBe(28)
    expect(repeatExp(5)).toBe(3)
    expect(repeatExp(1)).toBe(1)
    expect(repeatExp(0)).toBe(1)
  })

  it('levelExpRate: +5% per level the enemy is above, -5% per level below, 20%..150%', () => {
    expect(levelExpRate(10, 10)).toBe(1)
    expect(levelExpRate(10, 12)).toBe(1.1)
    expect(levelExpRate(10, 8)).toBe(0.9)
    expect(levelExpRate(1, 10)).toBe(1.45)
    expect(levelExpRate(1, 30)).toBe(1.5)
    expect(levelExpRate(30, 14)).toBe(0.2)
    expect(levelExpRate(50, 1)).toBe(0.2)
  })

  it('battleExp: base × level rate (× 50% when repeated), rounded up, at least 1, 0 stays 0', () => {
    expect(battleExp(100, { repeat: false, myLevel: 5, enemyLevel: 5 })).toBe(100)
    expect(battleExp(100, { repeat: false, myLevel: 5, enemyLevel: 9 })).toBe(120)
    expect(battleExp(100, { repeat: false, myLevel: 9, enemyLevel: 5 })).toBe(80)
    expect(battleExp(100, { repeat: true, myLevel: 5, enemyLevel: 5 })).toBe(50)
    expect(battleExp(100, { repeat: true, myLevel: 9, enemyLevel: 5 })).toBe(40)
    expect(battleExp(5, { repeat: true, myLevel: 50, enemyLevel: 1 })).toBe(1)
    expect(battleExp(0, { repeat: false, myLevel: 1, enemyLevel: 10 })).toBe(0)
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
