import type { Grade } from './types'

export const STAGE_EXP: Record<Grade, number> = { 1: 100, 2: 140, 3: 180, 4: 220, 5: 260, 6: 300 }
export const bossExp = (g: Grade): number => STAGE_EXP[g] * 5
/** 進化（2〜5段階目）に必要な経験値。添字0は1段階目 */
export const EVOLUTION_EXP = [0, 1300, 4240, 8740, 20480]

export const levelOfExp = (exp: number): number => Math.floor(exp / 100) + 1

export function evolutionOf(exp: number): 1 | 2 | 3 | 4 | 5 {
  let stage = 1
  EVOLUTION_EXP.forEach((need, i) => {
    if (exp >= need) stage = i + 1
  })
  return stage as 1 | 2 | 3 | 4 | 5
}

export function expProgress(exp: number): { stage: 1 | 2 | 3 | 4 | 5; from: number; to: number | null; remaining: number | null; ratio: number } {
  const stage = evolutionOf(exp)
  const from = EVOLUTION_EXP[stage - 1]
  if (stage === 5) return { stage, from, to: null, remaining: null, ratio: 1 }
  const to = EVOLUTION_EXP[stage]
  return { stage, from, to, remaining: to - exp, ratio: (exp - from) / (to - from) }
}
