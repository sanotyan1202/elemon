import type { Rng } from './random'
import type { Grade, QuestionType } from './types'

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

/** つぎの レベルまで（100 けいけんちごと）。しんかの レベルは 見せない */
export function levelProgress(exp: number): { level: number; toNextLevel: number; ratio: number } {
  const e = Math.max(0, Math.floor(exp))
  const into = e % 100
  return { level: levelOfExp(e), toNextLevel: 100 - into, ratio: into / 100 }
}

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

/**
 * なかまに なる確率。倒せない（にげられた・やられた）ときは 0。
 * ステージ: 100% から ミス 1回ごとに 30% へる（1ミス 70%、2ミス 40%、3ミス 10%、4ミス以上 0%）。ボス: 25%
 */
export function catchChance(mode: 'stage' | 'boss', r: { defeated: boolean; misses: number }): number {
  if (!r.defeated) return 0
  if (mode === 'boss') return 0.25
  return Math.max(0, 10 - 3 * Math.max(0, Math.floor(r.misses))) / 10
}

/** 書きバトルの 1問正解の 経験値の 倍率 */
export const WRITE_EXP_RATE = 1.2

/** 1問正解の 経験値。書きバトルは よみの 1.2 倍（切り上げ） */
export const expPerCorrect = (grade: Grade, type: QuestionType): number =>
  type === 'write' ? Math.ceil(EXP_PER_CORRECT[grade] * WRITE_EXP_RATE - 1e-9) : EXP_PER_CORRECT[grade]

export const rollCatch = (chance: number, rng: Rng): boolean => rng() < chance

/** 練習クリアに要る せいこう数 = ceil(字数 × 0.8)（10字なら8） */
export const practiceNeed = (charCount: number): number => Math.ceil(charCount * 0.8)

/** 練習クリア = せいこう数 ≥ ceil(字数 × 0.8) */
export const practiceCleared = (bestPractice: number, charCount: number): boolean =>
  charCount > 0 && bestPractice >= practiceNeed(charCount)

/** 練習の経験値 = せいこう数 × ceil(1問正解の経験値 ÷ 2) */
export const practiceExp = (grade: Grade, successes: number): number =>
  successes * Math.ceil(EXP_PER_CORRECT[grade] / 2)

/** 練習の1字ぶんの経験値（せいこうなら ceil(1問正解の経験値 ÷ 2)、ちがえば 0） */
export const practiceKanjiExp = (grade: Grade, success: boolean): number => practiceExp(grade, success ? 1 : 0)

/** 2回目以降の経験値（10%、切り上げ、最低1） */
export const repeatExp = (amount: number): number => Math.max(1, Math.ceil(amount * 0.1))

/** ボスを捕まえたとき、色ちがいになる確率 */
export const SHINY_CHANCE = 0.1

/** 色ちがい抽選。s1 / s2 は半々、はずれは null */
export function rollShiny(rng: Rng): 's1' | 's2' | null {
  const r = rng()
  if (r >= SHINY_CHANCE) return null
  return r < SHINY_CHANCE / 2 ? 's1' : 's2'
}
