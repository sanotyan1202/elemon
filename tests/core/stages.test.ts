import { describe, expect, it } from 'vitest'
import { findStage, parseStages } from '../../src/core/stages'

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

  it('rejects a stage without chars', () => {
    const bad = { grades: { '1': { stages: [{ id: 'g1-01' }], boss: { id: 'g1-boss' } } } }
    expect(() => parseStages(bad)).toThrow()
  })
})
