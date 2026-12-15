import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { EVOLUTION_EXP, STAGE_EXP, bossExp, evolutionOf, expProgress, levelOfExp } from '../../src/core/exp'
import type { Grade } from '../../src/core/types'

describe('exp', () => {
  it('levels up every 100 exp without a cap', () => {
    expect(levelOfExp(0)).toBe(1)
    expect(levelOfExp(99)).toBe(1)
    expect(levelOfExp(100)).toBe(2)
    expect(levelOfExp(27680)).toBe(277)
  })

  it('evolves at 1300, 4240, 8740 and 20480', () => {
    expect(evolutionOf(1299)).toBe(1)
    expect(evolutionOf(1300)).toBe(2)
    expect(evolutionOf(4240)).toBe(3)
    expect(evolutionOf(8740)).toBe(4)
    expect(evolutionOf(20480)).toBe(5)
  })

  it('evolution thresholds equal the exp of clearing every stage and boss up to grades 1, 2, 3 and 5', () => {
    const master: { grade: number }[] = JSON.parse(readFileSync('data/source/kanji-master.json', 'utf8'))
    let total = 0
    const sums: number[] = []
    for (const g of [1, 2, 3, 4, 5, 6] as Grade[]) {
      const count = master.filter((k) => k.grade === g).length
      total += Math.floor(count / 10) * STAGE_EXP[g] + bossExp(g)
      sums[g] = total
    }
    expect([sums[1], sums[2], sums[3], sums[5]]).toEqual(EVOLUTION_EXP.slice(1))
  })

  it('expProgress shows the exp left to the next evolution', () => {
    const p = expProgress(1000)
    expect(p).toMatchObject({ stage: 1, from: 0, to: 1300, remaining: 300 })
    expect(p.ratio).toBeCloseTo(0.769, 3)
    expect(expProgress(25000)).toMatchObject({ stage: 5, to: null, remaining: null, ratio: 1 })
  })
})
