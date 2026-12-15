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

/** 各すがたになるレベル（添字0は1段階目）。全員同じ。すがたが少ない子は、そこで止まる */
export const EVOLUTION_LEVELS: number[] = [1, 10, 25]

/** そのすがたの数（1〜3）に丸める */
const clampCount = (formCount: number): number => Math.min(EVOLUTION_LEVELS.length, Math.max(1, Math.floor(formCount) || 1))
const expOfLevel = (level: number): number => (level - 1) * 100

/** 今のすがた（1始まり）。formCount はその子のすがたの数（Creature.forms.length）。最後のすがたで止まる */
export function formOf(formCount: number, exp: number): number {
  const level = levelOfExp(exp)
  let form = 1
  EVOLUTION_LEVELS.slice(0, clampCount(formCount)).forEach((need, i) => {
    if (level >= need) form = i + 1
  })
  return form
}

export function growthProgress(
  formCount: number,
  exp: number,
): { form: number; level: number; toNextForm: number | null; ratio: number } {
  const count = clampCount(formCount)
  const form = formOf(count, exp)
  const level = levelOfExp(exp)
  if (form >= count) return { form, level, toNextForm: null, ratio: 1 }
  const levels = EVOLUTION_LEVELS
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
