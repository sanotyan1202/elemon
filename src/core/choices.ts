import type { Example, KanjiEntry } from './types'
import type { Rng } from './random'
import { answerReading, plainReading } from './reading'

const FILLERS = ['あ', 'い', 'う', 'え', 'お', 'か', 'き', 'く', 'け', 'こ']

function shuffle<T>(arr: T[], rng: Rng): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** 読みの4択。長さ4・重複なし・正解をちょうど1つ含み、順番はシャッフル。 */
export function makeReadingChoices(ex: Example, sameGrade: KanjiEntry[], rng: Rng): string[] {
  const correct = answerReading(ex)
  const picked: string[] = []
  const seen = new Set<string>([correct])

  const take = (candidates: string[]) => {
    for (const r of shuffle(candidates, rng)) {
      if (picked.length >= 3) return
      if (seen.has(r)) continue
      // 正解の語幹・活用形（いき/いきる など）は、読めた子ほど迷う紛らわしい選択肢なので出さない
      if (r.startsWith(correct) || correct.startsWith(r)) continue
      seen.add(r)
      picked.push(r)
    }
  }

  const own = sameGrade.find((e) => e.char === ex.char)
  const others = sameGrade.filter((e) => e.char !== ex.char).flatMap((e) => e.readings.map(plainReading))

  take(own ? own.readings.map(plainReading) : [])
  take(others.filter((r) => r.length === correct.length))
  take(others)
  take(FILLERS)

  return shuffle([correct, ...picked], rng)
}
