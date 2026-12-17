import type { Rng } from './random'
import type { Grade, QuestionType } from './types'

/** 1問正解ごとの経験値 */
export const EXP_PER_CORRECT: Record<Grade, number> = { 1: 5, 2: 8, 3: 12, 4: 16, 5: 20, 6: 25 }
/** ステージ初クリアのボーナス */
export const CLEAR_BONUS: Record<Grade, number> = { 1: 50, 2: 80, 3: 120, 4: 160, 5: 200, 6: 250 }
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

/** しんかに つかう モンスターの かたち（Creature が そのまま 入る） */
export interface Evolving {
  /** すがたの 絵（数だけ つかう） */
  forms: readonly unknown[]
  /** しんかする レベル（forms の数 - 1 こ、だんだん 大きく）。art-manifest.json の evolveAt */
  evolveAt?: readonly number[]
}

/** すがたの数の 上限 */
const MAX_FORMS = 3

/**
 * evolveAt が ない子の しんかレベル（すがたの数ごと）。
 * 3すがた: Lv.10 と Lv.25。2すがた（しんかは 1かいだけ）は おそめの Lv.25。
 */
export const DEFAULT_EVOLVE_AT: Record<number, readonly number[]> = { 1: [], 2: [25], 3: [10, 25] }

/** そのすがたの数（1〜3）に丸める */
const clampCount = (formCount: number): number => Math.min(MAX_FORMS, Math.max(1, Math.floor(formCount) || 1))
const expOfLevel = (level: number): number => (level - 1) * 100

/** 各すがたになるレベル（添字0は1段階目 = Lv.1）。モンスターごとの evolveAt、なければ DEFAULT_EVOLVE_AT */
export function evolutionLevels(c: Evolving): number[] {
  const count = clampCount(c.forms.length)
  const at = c.evolveAt && c.evolveAt.length === count - 1 ? c.evolveAt : DEFAULT_EVOLVE_AT[count]
  return [1, ...at]
}

/** 今のすがた（1始まり）。その子の しんかレベルで きまり、最後のすがたで止まる */
export function formOf(c: Evolving, exp: number): number {
  const level = levelOfExp(exp)
  let form = 1
  evolutionLevels(c).forEach((need, i) => {
    if (level >= need) form = i + 1
  })
  return form
}

export function growthProgress(
  c: Evolving,
  exp: number,
): { form: number; level: number; toNextForm: number | null; ratio: number } {
  const levels = evolutionLevels(c)
  const form = formOf(c, exp)
  const level = levelOfExp(exp)
  if (form >= levels.length) return { form, level, toNextForm: null, ratio: 1 }
  const from = expOfLevel(levels[form - 1])
  const to = expOfLevel(levels[form])
  return { form, level, toNextForm: to - exp, ratio: (exp - from) / (to - from) }
}

/**
 * なかまに なる確率。倒せない（にげられた・やられた）ときは 0。
 * ステージも ボスも おなじ: 100% から ミス 1回ごとに 20% へる（1ミス 80%、2ミス 60%、3ミス 40%、4ミス 20%、5ミス以上 0%）。
 * （ボスは 2026-12-16 から ステージと おなじ。mode は よぶ がわの ために のこす）
 */
export function catchChance(_mode: 'stage' | 'boss', r: { defeated: boolean; misses: number }): number {
  if (!r.defeated) return 0
  return Math.max(0, 10 - 2 * Math.max(0, Math.floor(r.misses))) / 10
}

/** 書く問題の 1問正解の 経験値の 倍率 */
export const WRITE_EXP_RATE = 1.2

/** 1問正解の 経験値。書く問題は よみの 1.2 倍（切り上げ） */
export const expPerCorrect = (grade: Grade, type: QuestionType): number =>
  type === 'write' ? Math.ceil(EXP_PER_CORRECT[grade] * WRITE_EXP_RATE - 1e-9) : EXP_PER_CORRECT[grade]

/** 正解した問題の 種類の ならびから、正解ぶんの 経験値（よみは そのまま、かきは 1.2 倍） */
export const correctExp = (grade: Grade, correctTypes: readonly QuestionType[]): number =>
  correctTypes.reduce((sum, t) => sum + expPerCorrect(grade, t), 0)

export const rollCatch =(chance: number, rng: Rng): boolean => rng() < chance

/** クリアずみを もう一度 やったときの 経験値の わりあい */
export const REPEAT_RATE = 0.5
/** 2回目以降の経験値（50%、切り上げ、最低1） */
export const repeatExp = (amount: number): number => Math.max(1, Math.ceil(amount * REPEAT_RATE - 1e-9))

/** レベルの差 1 ごとの 経験値の かわりかた（敵が つよいほど ふえ、よわいほど へる） */
export const LEVEL_GAP_STEP = 0.05
/** レベルの差による 倍率の 下限・上限 */
export const LEVEL_RATE_MIN = 0.2
export const LEVEL_RATE_MAX = 1.5

/**
 * 連れていった子と 敵の レベルの差による 経験値の 倍率。
 * 同じ レベルで 1 倍、敵が 1 つ 上なら +5%、1 つ 下なら -5%（20%〜150%）
 */
export function levelExpRate(myLevel: number, enemyLevel: number): number {
  const r = 1 + LEVEL_GAP_STEP * (Math.floor(enemyLevel) - Math.floor(myLevel))
  return Math.min(LEVEL_RATE_MAX, Math.max(LEVEL_RATE_MIN, Math.round(r * 100) / 100))
}

/**
 * バトルで 入る 経験値: もとの 経験値 × レベルの差の 倍率（× クリアずみなら 50%）。切り上げ、もとが 1 以上なら 最低 1
 */
export function battleExp(base: number, o: { repeat: boolean; myLevel: number; enemyLevel: number }): number {
  if (base <= 0) return 0
  const rate = levelExpRate(o.myLevel, o.enemyLevel) * (o.repeat ? REPEAT_RATE : 1)
  return Math.max(1, Math.ceil(base * rate - 1e-9))
}

/** ボスを捕まえたとき、色ちがいになる確率 */
export const SHINY_CHANCE = 0.1

/** 色ちがい抽選。s1 / s2 は半々、はずれは null */
export function rollShiny(rng: Rng): 's1' | 's2' | null {
  const r = rng()
  if (r >= SHINY_CHANCE) return null
  return r < SHINY_CHANCE / 2 ? 's1' : 's2'
}
