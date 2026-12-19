import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { creature, parseArtManifest } from '../../src/core/art'
import { expOfLevel, formOf } from '../../src/core/growth'
import { appearLevels } from '../../src/core/habitat'
import { CATCH_MATCH_MS, caughtLevel, liftsFor } from '../../src/core/liftLevels'
import { parseStages } from '../../src/core/stages'

const m = parseArtManifest(JSON.parse(readFileSync('public/art/art-manifest.json', 'utf8')))
const stages = parseStages(JSON.parse(readFileSync('public/data/stages.json', 'utf8')))
const c = (id: string) => creature(m, id)!

describe('appearLevels', () => {
  it('a stage enemy appears at the levels of its stages; a boss and its shiny at the boss level; a rare over its worlds', () => {
    // g1-01 は ワールド1の ステージ 1・2（Lv.1・2）
    expect(appearLevels(m, stages, c('g1-01'))).toEqual({ min: 1, max: 2 })
    expect(appearLevels(m, stages, c('g2-boss'))).toEqual({ min: 20, max: 20 })
    expect(appearLevels(m, stages, c('g2-boss-s1'))).toEqual({ min: 20, max: 20 })
    expect(appearLevels(m, stages, c('rare-g4'))).toEqual({ min: 31, max: 38 })
    expect(appearLevels(m, stages, c('ex-seiryu-1'))).toEqual({ min: 1, max: 8 })
    expect(appearLevels(m, stages, c('seiryu'))).toBeNull()
  })

  it('every non-starter is caught in its first form, at any level it appears', () => {
    for (const x of m.creatures) {
      const lv = appearLevels(m, stages, x)
      if (x.kind === 'starter') continue
      expect(lv, x.id).not.toBeNull()
      expect(formOf(x, expOfLevel(lv!.max)), x.id).toBe(1)
    }
  })
})

describe('liftsFor', () => {
  it('raises old catches below their lowest appear level, and leaves starters, unknown ids and high ones alone', () => {
    const rows = [
      { id: 'g1-01', exp: 0 },
      { id: 'g2-boss', exp: 100 },
      { id: 'g3-01', exp: expOfLevel(40) },
      { id: 'seiryu', exp: 0 },
      { id: 'x-unknown', exp: 0 },
    ]
    expect(liftsFor(m, stages, rows)).toEqual([
      // g1-01 の いちばん ひくい レベルは Lv.1 → 上げない
      { id: 'g2-boss', amount: expOfLevel(20) - 100 },
    ])
    expect(liftsFor(m, stages, [{ id: 'g2-01', exp: 0 }])).toEqual([{ id: 'g2-01', amount: expOfLevel(11) }])
    expect(liftsFor(m, stages, [{ id: 'g2-01', exp: expOfLevel(11) }])).toEqual([])
  })

  it('uses the battle right before the catch to find the level it was caught at', () => {
    const g1 = stages.find((g) => g.grade === 1)!
    const g2 = stages.find((g) => g.grade === 2)!
    const T = 1_000_000_000
    // rare-g4 は ワールド4の どの ステージにも 出る（Lv.31〜38）。さいごの ステージで つかまえた
    const g4 = stages.find((g) => g.grade === 4)!
    const last4 = g4.stages[g4.stages.length - 1].id
    const records = [
      { at: T - 60_000, stageId: g4.stages[0].id },
      { at: T - 1_000, stageId: last4 },
      { at: T + 5_000, stageId: g4.stages[0].id }, // つかまえた あとの バトルは みない
    ]
    expect(caughtLevel(m, stages, { id: 'rare-g4', exp: 0, firstCaughtAt: T }, records)).toBe(38)
    expect(liftsFor(m, stages, [{ id: 'rare-g4', exp: 0, firstCaughtAt: T }], records)).toEqual([{ id: 'rare-g4', amount: expOfLevel(38) }])
    // もう たかい ときは かえない
    expect(liftsFor(m, stages, [{ id: 'rare-g4', exp: expOfLevel(45), firstCaughtAt: T }], records)).toEqual([])
    // ボスは ボスの レベル
    expect(caughtLevel(m, stages, { id: 'g2-boss', exp: 0, firstCaughtAt: T }, [{ at: T - 500, stageId: g2.bossId }])).toBe(20)
    // すぐ前の バトルが その子の 出ない ステージ・古すぎる・記録が ない ときは 出る いちばん ひくい レベル
    expect(caughtLevel(m, stages, { id: 'rare-g4', exp: 0, firstCaughtAt: T }, [{ at: T - 500, stageId: g1.stages[0].id }])).toBe(31)
    expect(caughtLevel(m, stages, { id: 'rare-g4', exp: 0, firstCaughtAt: T }, [{ at: T - CATCH_MATCH_MS - 1, stageId: last4 }])).toBe(31)
    expect(caughtLevel(m, stages, { id: 'rare-g4', exp: 0 }, records)).toBe(31)
    expect(caughtLevel(m, stages, { id: 'seiryu', exp: 0, firstCaughtAt: T }, records)).toBeNull()
  })
})
