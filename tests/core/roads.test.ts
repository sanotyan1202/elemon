import { describe, expect, test } from 'vitest'
import { buildRoadGraph, isStageLocked, isUnlocked, nextStageOf, roadDepths, roadOf, shapeOf, type RoadGraph } from '../../src/core/roads'
import type { GradeStages } from '../../src/core/stages'
import type { Grade } from '../../src/core/types'

const ids = (grade: number, n: number) => Array.from({ length: n }, (_, i) => `g${grade}-${String(i + 1).padStart(2, '0')}`)
const graphOf = (n: number, grade = 1) => buildRoadGraph(ids(grade, n))

/** 段の 並びを 1始まりの ステージ番号で */
const shape = (g: RoadGraph) =>
  g.segments.map((s) => (s.kind === 'run' ? s.stages.map((i) => i + 1) : s.branches.map((b) => b.map((i) => i + 1))))

describe('buildRoadGraph', () => {
  test('8 stages: 1→2→{3→4 | 5→6}→7→8', () => {
    const g = graphOf(8)
    expect(shape(g)).toEqual([[1, 2], [[3, 4], [5, 6]], [7, 8]])
    expect(g.preds).toEqual([[], [0], [1], [2], [1], [4], [3, 5], [6]])
  })

  test('16 stages: straight 2, fork 3+3, merge 1, fork 3+3, merge 1', () => {
    expect(shape(graphOf(16))).toEqual([
      [1, 2],
      [[3, 4, 5], [6, 7, 8]],
      [9],
      [[10, 11, 12], [13, 14, 15]],
      [16],
    ])
    expect(shapeOf(16)).toBe('2 F3 1 F3 1')
  })

  test('20 stages: branches are never longer than 3', () => {
    expect(shapeOf(20)).toBe('2 F2 2 F2 2 F2 2')
  })

  test('small grades stay straight; 7 gets one small fork', () => {
    expect(shapeOf(0)).toBe('')
    expect(shapeOf(1)).toBe('1')
    expect(shapeOf(2)).toBe('2')
    expect(shapeOf(6)).toBe('6')
    expect(shapeOf(7)).toBe('2 F2 1')
    expect(shapeOf(12)).toBe('2 F2 1 F2 1')
  })

  test('every stage appears exactly once and the graph is well formed (many counts)', () => {
    for (let n = 0; n <= 40; n++) {
      const g = graphOf(n)
      const seen = g.segments.flatMap((s) => (s.kind === 'run' ? s.stages : s.branches.flat()))
      expect(seen).toEqual(Array.from({ length: n }, (_, i) => i)) // 順番どおり ぜんぶ 1回
      expect(g.preds).toHaveLength(n)
      if (n > 0) expect(g.preds[0]).toEqual([])
      for (let i = 1; i < n; i++) {
        expect(g.preds[i].length).toBeGreaterThanOrEqual(1)
        for (const p of g.preds[i]) expect(p).toBeLessThan(i)
      }
      // さいごは 1本道（ボスへは 1つの ステージから）
      if (n > 0) expect(g.segments[g.segments.length - 1].kind).toBe('run')
      for (const s of g.segments) if (s.kind === 'fork') expect(s.branches[0].length).toBe(s.branches[1].length)
      for (const s of g.segments) if (s.kind === 'fork') expect(s.branches[0].length).toBeLessThanOrEqual(3)
      expect(buildRoadGraph(ids(1, n))).toEqual(g) // いつも おなじ
    }
  })

  test('the 12-character last stage (grade 4, 20 stages) changes nothing: the graph depends on the count only', () => {
    expect(shape(graphOf(20, 4))).toEqual(shape(graphOf(20, 3)))
    expect(graphOf(20, 4).ids[19]).toBe('g4-20')
  })

  test('depth: parallel branch stages share a depth; the merge comes after the longer side', () => {
    const d = roadDepths(graphOf(8))
    expect(d).toEqual([0, 1, 2, 3, 2, 3, 4, 5])
  })
})

describe('isUnlocked', () => {
  const g = graphOf(8, 1)
  const set = (...n: number[]) => new Set(n.map((i) => `g1-0${i}`))

  test('the first stage is always open; the next one needs the previous one cleared', () => {
    expect(isUnlocked('g1-01', set(), g)).toBe(true)
    expect(isUnlocked('g1-02', set(), g)).toBe(false)
    expect(isUnlocked('g1-02', set(1), g)).toBe(true)
  })

  test('clearing the stage before the fork opens both branches', () => {
    expect(isUnlocked('g1-03', set(1), g)).toBe(false)
    expect(isUnlocked('g1-05', set(1), g)).toBe(false)
    expect(isUnlocked('g1-03', set(1, 2), g)).toBe(true)
    expect(isUnlocked('g1-05', set(1, 2), g)).toBe(true)
    expect(isUnlocked('g1-04', set(1, 2), g)).toBe(false)
  })

  test('the merge opens when the end of EITHER branch is cleared', () => {
    expect(isUnlocked('g1-07', set(1, 2, 3), g)).toBe(false)
    expect(isUnlocked('g1-07', set(1, 2, 3, 4), g)).toBe(true)
    expect(isUnlocked('g1-07', set(1, 2, 5, 6), g)).toBe(true)
    expect(isUnlocked('g1-08', set(1, 2, 5, 6), g)).toBe(false)
  })

  test('existing progress: cleared stages stay open, and their successors open', () => {
    // ルールより前に 1, 2, 6 だけ クリアしていた
    const c = set(1, 2, 6)
    expect(isUnlocked('g1-06', c, g)).toBe(true)
    expect(isUnlocked('g1-07', c, g)).toBe(true)
    expect(isUnlocked('g1-03', c, g)).toBe(true)
    expect(isUnlocked('g1-05', c, g)).toBe(true)
    expect(isUnlocked('g1-04', c, g)).toBe(false)
    expect(isUnlocked('g1-08', c, g)).toBe(false)
    // 先のほうだけ クリアしていても、それは あそべる
    expect(isUnlocked('g1-08', set(8), g)).toBe(true)
  })

  test('ids outside the graph are not unlocked', () => {
    expect(isUnlocked('g2-01', set(), g)).toBe(false)
  })
})

describe('grade helpers', () => {
  const grade = (gr: Grade, n: number): GradeStages => ({
    grade: gr,
    bossId: `g${gr}-boss`,
    stages: ids(gr, n).map((id, index) => ({ id, grade: gr, index, chars: ['一'] })),
  })
  const all = [grade(1, 8), grade(2, 16)]
  const set = (...xs: string[]) => new Set(xs)

  test('isStageLocked: per grade, the first stage is open; the boss and unknown ids are not stages', () => {
    expect(isStageLocked(all, 'g1-01', set())).toBe(false)
    expect(isStageLocked(all, 'g2-01', set())).toBe(false)
    expect(isStageLocked(all, 'g2-02', set('g1-01'))).toBe(true)
    expect(isStageLocked(all, 'g2-02', set('g2-01'))).toBe(false)
    expect(isStageLocked(all, 'g1-boss', set())).toBe(false)
    expect(isStageLocked(all, 'nope', set())).toBe(false)
    expect(roadOf(all[0])).toBe(roadOf(all[0]))
  })

  test('nextStageOf: furthest open stage not cleared yet; ties take the lower number; none when all cleared', () => {
    const g = all[0]
    expect(nextStageOf(g, set())).toBe('g1-01')
    expect(nextStageOf(g, set('g1-01', 'g1-02'))).toBe('g1-03')
    expect(nextStageOf(g, set('g1-01', 'g1-02', 'g1-05'))).toBe('g1-06')
    expect(nextStageOf(g, set('g1-01', 'g1-02', 'g1-03', 'g1-04'))).toBe('g1-07')
    expect(nextStageOf(g, set(...ids(1, 8)))).toBeNull()
  })
})
