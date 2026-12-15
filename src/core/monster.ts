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

/** こうげき（atk）と たいりょく（hp）。art.ts の Stats と 同じ形 */
export interface BattleStats {
  atk: number
  hp: number
}

/** レベルが 1 あがるごとに こうげき・たいりょくが 何倍に なるか（同じ レベルどうしなら 差は 出ない） */
export const STAT_GROWTH = 1.04

/**
 * 敵（ステージの敵・ボス）の こうげきの 倍率。同じ レベル・ふつうの 種類どうしで
 * 「倒すのに 10 問（たいりょく 100 ÷ こうげき 10）、耐えられる ミス 4 回（100 ÷ (10 × 2.5)）」に なる
 */
export const ENEMY_POWER = 2.5

/** 敵を 倒すのに 要る 正解の 数の はんい */
export const HITS_MIN = 7
export const HITS_MAX = 13
/** こちらが 耐えられる ミスの 数の はんい */
export const FAINT_MIN = 3
export const FAINT_MAX = 7

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

/**
 * そのレベルの こうげき・たいりょく（Lv.1 の 値 × STAT_GROWTH^(Lv−1)）。計算は まるめずに、
 * 見せるときだけ shownStats で 四捨五入する（同じ レベルどうしの 比が ずれないように）
 */
export function statsAt(base: BattleStats, level: number): BattleStats {
  const k = Math.pow(STAT_GROWTH, Math.max(0, Math.floor(level) - 1))
  return { atk: base.atk * k, hp: base.hp * k }
}

/** 見せる 数字（四捨五入、さいてい 1） */
export const shownStats = (s: BattleStats): BattleStats => ({
  atk: Math.max(1, Math.round(s.atk)),
  hp: Math.max(1, Math.round(s.hp)),
})

/** 敵が 1回 あてる こうげき（ENEMY_POWER 倍） */
export const enemyDamage = (enemy: BattleStats): number => enemy.atk * ENEMY_POWER

/** 割り算の 切り上げ（ちょうど 割りきれるときの 小さな ずれは むし） */
const ceilDiv = (a: number, b: number) => Math.ceil(a / b - 1e-9)

/**
 * バトルの かず: 敵を 倒すのに 要る 正解 = ceil(敵の たいりょく ÷ こちらの こうげき) を 7〜13 に、
 * 耐えられる ミス = ceil(こちらの たいりょく ÷ 敵の こうげき) を 3〜7 に おさめる（ステージも ボスも）
 */
export function battleNumbers(player: BattleStats, enemy: BattleStats): { hits: number; toFaint: number } {
  return {
    hits: clamp(ceilDiv(enemy.hp, Math.max(1e-6, player.atk)), HITS_MIN, HITS_MAX),
    toFaint: clamp(ceilDiv(player.hp, Math.max(1e-6, enemyDamage(enemy))), FAINT_MIN, FAINT_MAX),
  }
}

/**
 * 見せる HP: さいだい × (1 − うけた回数 ÷ 倒れる回数) の 切り上げ（バーと そろう）。
 * 1回の ダメージの 数字は さいだい ÷ 倒れる回数（四捨五入）。taken は 半分（0.5 回）でも よい
 */
export function shownHp(maxHp: number, taken: number, toFall: number): number {
  if (!(toFall > 0)) return 0
  return Math.max(0, Math.min(maxHp, Math.ceil(maxHp * (1 - taken / toFall) - 1e-9)))
}
export const hitSize = (maxHp: number, toFall: number): number => (toFall > 0 ? Math.max(1, Math.round(maxHp / toFall)) : 0)

/**
 * なぞり練習の 回復 = 敵の こうげき 半分（0.5 回ぶん。2回 回復すると ミス 1回が もどる）。
 * うけた ダメージは「半分の こうげき」の 単位で 数える（ミス 1回 = HIT_UNITS）
 */
export const HIT_UNITS = 2
export const HEAL_UNITS = 1
/** 回復の 数字（さいだい ÷ 倒れる回数 ÷ 2、四捨五入、さいてい 1） */
export const healSize = (maxHp: number, toFall: number): number =>
  toFall > 0 ? Math.max(1, Math.round((maxHp * HEAL_UNITS) / (toFall * HIT_UNITS))) : 0
