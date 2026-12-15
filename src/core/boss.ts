import { shuffle, type Rng } from './random'
import type { QuestionType } from './types'
import type { QuestionStat } from './weakness'

export const BOSS_QUESTIONS = 10

interface CharTally {
  char: string
  read: number
  write: number
  weakness: number
}

/**
 * ボスの問題を選ぶ。chars のうち、まちがえた回数（読み＋書き）の多い順に n 字。
 * 同数は苦手度の合計、さらに同じならランダム（まちがいのない字もランダムに並ぶ）。
 * 1字ごとの種類は、まちがいの多いほう（同数ならランダム）。
 */
export function pickBossQuestions(
  chars: string[],
  stats: QuestionStat[],
  n: number,
  rng: Rng,
): { char: string; type: QuestionType }[] {
  const tally = new Map<string, CharTally>()
  for (const char of chars) tally.set(char, { char, read: 0, write: 0, weakness: 0 })
  for (const s of stats) {
    const t = tally.get(s.char)
    if (!t) continue
    t[s.type] += s.wrong
    t.weakness += Math.max(0, s.weakness)
  }
  const wrongOf = (t: CharTally) => t.read + t.write
  // 先にシャッフルしてから安定ソートし、同順位をランダムにする
  const ranked = shuffle([...tally.values()], rng).sort((a, b) => wrongOf(b) - wrongOf(a) || b.weakness - a.weakness)
  return ranked.slice(0, n).map((t) => ({
    char: t.char,
    type: t.read > t.write ? 'read' : t.write > t.read ? 'write' : rng() < 0.5 ? 'read' : 'write',
  }))
}
