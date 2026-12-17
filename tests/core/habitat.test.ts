import { describe, expect, it } from 'vitest'
import { creature, enemiesOf, parseArtManifest } from '../../src/core/art'
import { habitatOf, STARTER_HABITAT } from '../../src/core/habitat'
import { plainText } from '../../src/core/kanjiText'
import type { GradeStages } from '../../src/core/stages'
import type { Grade } from '../../src/core/types'
import manifestJson from '../../public/art/art-manifest.json'

const starter = (id: string) => ({ id, name: id, kind: 'starter', forms: [1, 2, 3].map((n) => `m/${id}-${n}.svg`) })
const enemy = (id: string, grade: number) => ({ id, name: id, kind: 'enemy', grade, forms: [`e/${id}.svg`] })

const raw = () => ({
  creatures: [
    starter('seiryu'),
    starter('byakko'),
    starter('suzaku'),
    ...Array.from({ length: 10 }, (_, i) => enemy(`g2-${i + 1}`, 2)),
    enemy('g3-1', 3),
    enemy('g3-2', 3),
    enemy('g3-3', 3),
    { id: 'g2-boss', name: 'ボス', kind: 'boss', grade: 2, forms: ['b/2.svg'] },
    { id: 'g2-boss-s1', name: 'ボス', kind: 'boss', grade: 2, variantOf: 'g2-boss', forms: ['b/2s.svg'] },
    { id: 'ex-seiryu-1', name: 'レア', kind: 'enemy', grade: 1, exclusiveTo: 'seiryu', rareGrades: [2, 1], forms: ['r/1.svg'] },
    { id: 'rare-g3', name: 'みんなの レア', kind: 'enemy', grade: 3, rare: true, rareGrades: [3], forms: ['r/3.svg'] },
  ] as any[],
  fallbackEnemy: { file: 'fallback-enemy.svg', name: 'まもの' },
})

const gradeStages = (grade: Grade, count: number): GradeStages => ({
  grade,
  bossId: `g${grade}-boss`,
  stages: Array.from({ length: count }, (_, index) => ({ id: `g${grade}-s${index + 1}`, grade, index, chars: ['一'] })),
})

describe('habitatOf (であえる ばしょ)', () => {
  const m = parseArtManifest(raw())
  // ワールド2: 9 ステージ → 5くみ（さいごは ステージ9 だけ）。10匹 → 2匹ずつ
  // ワールド3: 8 ステージ → 4くみ。3匹 → 2匹ずつ くばりなおす
  const stages = [gradeStages(2, 9), gradeStages(3, 8)]
  const at = (id: string) => habitatOf(m, stages, creature(m, id)!)

  it('enemies: the 1-based stage numbers of their pair', () => {
    expect(at('g2-1')).toBe('ワールド2 ステージ 1・2')
    expect(at('g2-6')).toBe('ワールド2 ステージ 5・6')
    // さいごの くみが 1つだけの ステージ
    expect(at('g2-10')).toBe('ワールド2 ステージ 9')
  })

  it('enemies in several pairs list them all', () => {
    // [g3-1,g3-2] [g3-3,g3-1] [g3-2,g3-3] [g3-1,g3-2]
    expect(at('g3-1')).toBe('ワールド3 ステージ 1・2、3・4、7・8')
    expect(at('g3-3')).toBe('ワールド3 ステージ 3・4、5・6')
  })

  it('bosses, shiny variants, rares and starters', () => {
    expect(at('g2-boss')).toBe('ワールド2の ボス')
    expect(at('g2-boss-s1')).toBe('ワールド2の ボス（まれに）')
    expect(at('ex-seiryu-1')).toBe('ワールド1・2の ステージ（まれに）')
    expect(at('rare-g3')).toBe('ワールド3の ステージ（まれに）')
    expect(at('byakko')).toBe(STARTER_HABITAT)
    expect(plainText(STARTER_HABITAT)).toBe('さいしょに えらべる なかま')
  })

  it('is null when the stages of the world are unknown', () => {
    expect(habitatOf(m, [], creature(m, 'g2-1')!)).toBeNull()
  })

  it('every normal enemy of the real data has a place', async () => {
    const { readFileSync } = await import('node:fs')
    const { parseStages } = await import('../../src/core/stages')
    const real = parseArtManifest(manifestJson)
    const realStages = parseStages(JSON.parse(readFileSync('public/data/stages.json', 'utf8')))
    for (const g of realStages) {
      for (const c of enemiesOf(real, g.grade)) expect(habitatOf(real, realStages, c), c.id).toMatch(/^ワールド\d ステージ \d/)
    }
    // レアは ワールド ひとつだけ
    for (const c of real.creatures.filter((x) => x.rare)) {
      expect(habitatOf(real, realStages, c), c.id).toBe(`ワールド${c.grade}の ステージ（まれに）`)
    }
  })
})
