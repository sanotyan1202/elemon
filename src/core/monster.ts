import type { Grade } from './types'

export type Species = 'seiryu' | 'byakko' | 'suzaku'
export const SPECIES: Species[] = ['seiryu', 'byakko', 'suzaku']

/** 敵の残りHPを 0〜1 の割合で返す。hits 回の正解で 0 になる。 */
export function enemyHp(correct: number, hits: number): number {
  if (!(hits > 0)) return 0
  return Math.max(0, 1 - correct / hits)
}

export function battleOutcome(correct: number, hits: number): 'win' | 'flee' {
  return correct >= hits ? 'win' : 'flee'
}

/**
 * 学年ごとの 敵のレベル（最初のステージ・最後のステージ・ボス）。
 * 1〜4年は 設計書の表のとおり。5・6年は まだ決まっていないので、4年までの ながれ
 * （ステージは 20 あがる、ボスは 最後のステージ +4、つぎの学年は ボス +1 から）を のばした 仮の値。
 */
export const ENEMY_LEVELS: Record<Grade, { first: number; last: number; boss: number }> = {
  1: { first: 1, last: 8, boss: 10 },
  2: { first: 10, last: 25, boss: 28 },
  3: { first: 25, last: 44, boss: 48 },
  4: { first: 45, last: 64, boss: 68 },
  5: { first: 69, last: 88, boss: 92 },
  6: { first: 93, last: 112, boss: 116 },
}

/** 敵のレベル。ステージは 最初から最後まで 均等に上がる（stageIndex は 0 始まり、範囲外は端に丸める） */
export function enemyLevel(grade: Grade, stage: number | 'boss', stageCount: number): number {
  const t = ENEMY_LEVELS[grade]
  if (stage === 'boss') return t.boss
  if (stageCount <= 1) return t.first
  const i = Math.min(stageCount - 1, Math.max(0, Math.floor(stage)))
  return t.first + Math.round((i * (t.last - t.first)) / (stageCount - 1))
}

/** こちらが 耐えられる まちがいの数 = clamp(5 + round((こちらのLv − 敵のLv) / 3), 1, 8) */
export function hitsToFaint(playerLevel: number, enemyLv: number): number {
  return Math.min(8, Math.max(1, 5 + Math.round((playerLevel - enemyLv) / 3)))
}

/** ステージの敵を たおすのに 要る 正解の数: 8。こちらが 5 以上 高ければ 7、10 以上 高ければ 6 */
export function hitsToDefeat(playerLevel: number, enemyLv: number): number {
  const diff = playerLevel - enemyLv
  return diff >= 10 ? 6 : diff >= 5 ? 7 : 8
}

/** こちらの のこりHP（0〜1）。toFaint 回 まちがえると 0 */
export function playerHp(wrong: number, toFaint: number): number {
  if (!(toFaint > 0)) return 0
  return Math.max(0, 1 - wrong / toFaint)
}

/** 1回の こうげきで へる こちらのHP（見せる数字）。さいだいHP = これ × 耐えられる回数 */
export const PLAYER_HP_PER_HIT = 10

/** 書きバトルの なぞり練習を まちがえずに できたときに もどる HP（1回の こうげき ぶん） */
export const HEAL_HP = PLAYER_HP_PER_HIT
