import { WEAKNESS_RIGHT, WEAKNESS_WRONG, WEIGHT_FACTOR } from './config'
import { shuffle, type Rng } from './random'
import type { QuestionType } from './types'

export interface QuestionStat {
  id: string
  char: string
  type: QuestionType
  wrong: number
  right: number
  weakness: number
  lastCorrect: boolean | null
  lastAt: number | null
}

export function emptyStat(id: string, char: string, type: QuestionType): QuestionStat {
  return { id, char, type, wrong: 0, right: 0, weakness: 0, lastCorrect: null, lastAt: null }
}

export function applyAnswer(stat: QuestionStat, correct: boolean, now: number): QuestionStat {
  return correct
    ? { ...stat, right: stat.right + 1, weakness: Math.max(0, stat.weakness - WEAKNESS_RIGHT), lastCorrect: true, lastAt: now }
    : { ...stat, wrong: stat.wrong + 1, weakness: stat.weakness + WEAKNESS_WRONG, lastCorrect: false, lastAt: now }
}

export function weightOf(stat: QuestionStat | undefined): number {
  return 1 + WEIGHT_FACTOR * Math.max(0, stat?.weakness || 0)
}

export interface Candidate {
  id: string
  char: string
}

/** 重み付きで非復元抽出。選んだ字と同じ char の候補は以後除外する。 */
export function pickQuestions(
  cands: Candidate[],
  stats: Map<string, QuestionStat>,
  n: number,
  rng: Rng,
): Candidate[] {
  let pool = cands.slice()
  const picked: Candidate[] = []
  while (picked.length < n && pool.length > 0) {
    const weights = pool.map((c) => weightOf(stats.get(c.id)))
    const total = weights.reduce((a, b) => a + b, 0)
    let r = rng() * total
    let idx = pool.length - 1
    for (let i = 0; i < pool.length; i++) {
      r -= weights[i]
      if (r < 0) {
        idx = i
        break
      }
    }
    const chosen = pool[idx]
    picked.push(chosen)
    pool = pool.filter((c) => c.char !== chosen.char)
  }
  return picked
}

/**
 * chars の字ごとに候補を1つ（苦手度の重みつき）選び、字の順をシャッフルする。
 * 候補のない字はとばす。
 */
export function pickOnePerChar(
  cands: Candidate[],
  stats: Map<string, QuestionStat>,
  chars: readonly string[],
  rng: Rng,
): Candidate[] {
  const picked = [...new Set(chars)].flatMap((char) => pickQuestions(cands.filter((c) => c.char === char), stats, 1, rng))
  return shuffle(picked, rng)
}
