import { describe, expect, it } from 'vitest'
import { enemyLevelOf, findStage, parseStages } from '../../src/core/stages'

const good = {
  grades: { '1': { stages: [{ id: 'g1-01', chars: ['一', '二'] }], boss: { id: 'g1-boss' } } },
}

describe('parseStages', () => {
  it('parses grades with indexed stages', () => {
    const all = parseStages(good)
    expect(all).toEqual([
      { grade: 1, stages: [{ id: 'g1-01', grade: 1, index: 0, chars: ['一', '二'] }], bossId: 'g1-boss' },
    ])
    expect(findStage(all, 'g1-01')?.chars).toEqual(['一', '二'])
    expect(findStage(all, 'g9-01')).toBeNull()
  })

  it('gives the enemy level of a stage or a boss by id', () => {
    const all = parseStages({
      grades: {
        '2': {
          stages: Array.from({ length: 16 }, (_, i) => ({ id: `g2-${i + 1}`, chars: ['x'] })),
          boss: { id: 'g2-boss' },
        },
      },
    })
    expect(enemyLevelOf(all, 'g2-1')).toBe(11)
    expect(enemyLevelOf(all, 'g2-8')).toBe(14)
    expect(enemyLevelOf(all, 'g2-16')).toBe(18)
    expect(enemyLevelOf(all, 'g2-boss')).toBe(20)
    expect(enemyLevelOf(all, 'nope')).toBeNull()
  })

  it('the real stage data matches the design table', async () => {
    const { readFileSync } = await import('node:fs')
    const all = parseStages(JSON.parse(readFileSync('public/data/stages.json', 'utf8')))
    const levels = (g: number) => {
      const gs = all.find((x) => x.grade === g)!
      return [enemyLevelOf(all, gs.stages[0].id), enemyLevelOf(all, gs.stages[gs.stages.length - 1].id), enemyLevelOf(all, gs.bossId)]
    }
    expect(levels(1)).toEqual([1, 8, 10])
    expect(levels(2)).toEqual([11, 18, 20])
    expect(levels(3)).toEqual([21, 28, 30])
    expect(levels(4)).toEqual([31, 38, 40])
    expect(levels(5)).toEqual([41, 48, 50])
    expect(levels(6)).toEqual([51, 58, 60])
  })

  it('rejects a stage without chars', () => {
    const bad = { grades: { '1': { stages: [{ id: 'g1-01' }], boss: { id: 'g1-boss' } } } }
    expect(() => parseStages(bad)).toThrow()
  })
})
