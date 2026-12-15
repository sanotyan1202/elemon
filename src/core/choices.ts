import type { Example, KanjiEntry } from './types'
import { shuffle, type Rng } from './random'
import { answerReading, stemReading } from './reading'

const FILLERS = ['あ', 'い', 'う', 'え', 'お', 'か', 'き', 'く', 'け', 'こ']

/** 濁点・半濁点を無視した比較用の形（がみ と かみ を同一視する） */
const base = (s: string) => s.normalize('NFD').replace(/[゙゚]/g, '').normalize('NFC')

/**
 * 読みの4択（漢字部分の読みのみ・送り仮名なし）。
 * 長さ4・重複なし・正解をちょうど1つ含み、順番はシャッフル。
 * 正解と濁点違いだけの読み（がみ に対する かみ）は、この文脈でも正しく見えるので出さない。
 */
export function makeReadingChoices(ex: Example, sameGrade: KanjiEntry[], rng: Rng): string[] {
  const correct = answerReading(ex)
  const correctBase = base(correct)
  const picked: string[] = []
  const seen = new Set<string>([correct])

  const take = (candidates: string[]) => {
    for (const r of shuffle(candidates, rng)) {
      if (picked.length >= 3) return
      if (r === '' || seen.has(r)) continue
      if (base(r) === correctBase) continue
      seen.add(r)
      picked.push(r)
    }
  }

  const own = sameGrade.find((e) => e.char === ex.char)
  const others = sameGrade.filter((e) => e.char !== ex.char).flatMap((e) => e.readings.map(stemReading))

  take(own ? own.readings.map(stemReading) : [])
  take(others.filter((r) => r.length === correct.length))
  take(others)
  take(FILLERS)

  return shuffle([correct, ...picked], rng)
}
