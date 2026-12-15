import type { CreatureKind } from './art'
import type { Rng } from './random'
import type { Grade } from './types'

/** 1問正解ごとの経験値 */
export const EXP_PER_CORRECT: Record<Grade, number> = { 1: 5, 2: 10, 3: 20, 4: 35, 5: 55, 6: 80 }
/** ステージ初クリアのボーナス */
export const CLEAR_BONUS: Record<Grade, number> = { 1: 50, 2: 100, 3: 200, 4: 350, 5: 550, 6: 800 }
/** ボス初クリアのボーナス */
export const bossBonus = (g: Grade): number => CLEAR_BONUS[g] * 5
/** 同じ子を2回目以降に捕まえたときのボーナス */
export const duplicateBonus = (g: Grade): number => CLEAR_BONUS[g]

/** レベル = 1 + floor(経験値 ÷ 100)。上限なし */
export const levelOfExp = (exp: number): number => Math.floor(exp / 100) + 1

/** 各すがたになるレベル（添字0は1段階目） */
export const EVOLUTION_LEVELS: { starter: number[]; caught: number[] } = {
  starter: [1, 10, 25, 45, 70],
  caught: [1, 10, 25],
}

const levelsOf = (kind: CreatureKind): number[] => (kind === 'starter' ? EVOLUTION_LEVELS.starter : EVOLUTION_LEVELS.caught)
const expOfLevel = (level: number): number => (level - 1) * 100

/** 今のすがた（1始まり） */
export function formOf(kind: CreatureKind, exp: number): number {
  const level = levelOfExp(exp)
  let form = 1
  levelsOf(kind).forEach((need, i) => {
    if (level >= need) form = i + 1
  })
  return form
}

export function growthProgress(
  kind: CreatureKind,
  exp: number,
): { form: number; level: number; toNextForm: number | null; ratio: number } {
  const levels = levelsOf(kind)
  const form = formOf(kind, exp)
  const level = levelOfExp(exp)
  if (form >= levels.length) return { form, level, toNextForm: null, ratio: 1 }
  const from = expOfLevel(levels[form - 1])
  const to = expOfLevel(levels[form])
  return { form, level, toNextForm: to - exp, ratio: (exp - from) / (to - from) }
}

/** つかまえる確率。倒せない（にげられた）ときは 0 */
export function catchChance(mode: 'stage' | 'boss' | 'grade', correct: number, total: number): number {
  if (mode === 'grade') return correct >= 6 ? (correct - 5) * 0.1 : 0
  if (total <= 0 || correct < total) return 0
  return mode === 'stage' ? 0.5 : 0.25
}

export const rollCatch = (chance: number, rng: Rng): boolean => rng() < chance
