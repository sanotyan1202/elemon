import type { QuestionStat } from './weakness'

export type Species = 'seiryu' | 'byakko' | 'suzaku'
export const SPECIES: Species[] = ['seiryu', 'byakko', 'suzaku']

const MAX_LEVEL = 103
export const STAGE_THRESHOLDS = [0, 80, 240, 440, 700]
export const WIN_HITS = 6

/** 字ごとに、read と write それぞれの最新の記録がどちらも正解なら「覚えた」。 */
export function learnedChars(stats: QuestionStat[]): Set<string> {
  const latest = new Map<string, QuestionStat>()
  for (const s of stats) {
    if (s.lastAt === null) continue
    const key = `${s.char}:${s.type}`
    const cur = latest.get(key)
    if (!cur || (cur.lastAt as number) < s.lastAt) latest.set(key, s)
  }
  const learned = new Set<string>()
  for (const s of latest.values()) {
    if (s.type === 'read' && s.lastCorrect && latest.get(`${s.char}:write`)?.lastCorrect) learned.add(s.char)
  }
  return learned
}

export function levelOf(maxLearned: number): number {
  if (!(maxLearned > 0)) return 1
  return Math.min(MAX_LEVEL, 1 + Math.floor(maxLearned / 10))
}

export function stageOf(maxLearned: number): 1 | 2 | 3 | 4 | 5 {
  let stage = 1
  STAGE_THRESHOLDS.forEach((t, i) => {
    if (maxLearned >= t) stage = i + 1
  })
  return stage as 1 | 2 | 3 | 4 | 5
}

/** 敵の残りHPを 0〜1 の割合で返す。 */
export function enemyHp(correct: number): number {
  return Math.max(0, 1 - correct / WIN_HITS)
}

export function battleOutcome(correct: number): 'win' | 'flee' {
  return correct >= WIN_HITS ? 'win' : 'flee'
}
