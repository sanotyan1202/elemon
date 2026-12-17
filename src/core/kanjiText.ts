import type { GradeStages } from './stages'
import type { Grade, GradeMap } from './types'

/**
 * 地の文の 漢字（spec: 2026-12-17-elemon-kanji-text-design）。
 * 文は 語ごとの 印 `{漢字の 形|よみ}` を もつ（例: `{本当|ほんとう}に {読み|よみ}`）。印の 外は そのまま。
 * 表示の ときに、印の 中の 漢字が ぜんぶ ならった 漢字なら 形、1つでも まだなら よみ（まぜ書きは しない）。
 * ふりがなは つけない。
 */

const MARK = /\{([^{}|]+)\|([^{}|]+)\}/g
const HAN = /\p{Script=Han}/u
const REPEAT = '々'

/** ならった 漢字 なし（ぜんぶ ひらがな） */
export const NO_KANJI: ReadonlySet<string> = new Set()

const isKanji = (ch: string) => ch !== REPEAT && HAN.test(ch)

/** 語の 漢字が ぜんぶ ならった 漢字か（々 は 前の 字に したがう） */
const allLearned = (surface: string, learned: ReadonlySet<string>) =>
  [...surface].every((ch) => !isKanji(ch) || learned.has(ch))

/** 印つきの 文を、ならった 漢字で 表示する 文に */
export function kanjify(text: string, learned: ReadonlySet<string>): string {
  if (!text.includes('{')) return text
  return text.replace(MARK, (_, surface: string, reading: string) => (allLearned(surface, learned) ? surface : reading))
}

/** 印を ぜんぶ よみに もどした 文（ならった 漢字 なし）。今までの ひらがなの 文と おなじ */
export const plainText = (text: string): string => kanjify(text, NO_KANJI)

/** 文の 中の 印（語の 形と よみ） */
export function annotationsOf(text: string): { surface: string; reading: string }[] {
  return [...text.matchAll(MARK)].map((m) => ({ surface: m[1], reading: m[2] }))
}

/** ボスを たおした ワールド（学年）。小さい じゅん */
export function clearedBossGrades(
  stages: readonly GradeStages[],
  progress: Iterable<{ id: string; clearedAt: number | null }>,
): Grade[] {
  const cleared = new Set<string>()
  for (const p of progress) if (p.clearedAt != null) cleared.add(p.id)
  return stages
    .filter((g) => cleared.has(g.bossId))
    .map((g) => g.grade)
    .sort((a, b) => a - b)
}

/** その 学年たちの 漢字（kanji-grades.json の 表から） */
export function learnedKanji(gradeMap: GradeMap | Readonly<Record<string, number>>, grades: readonly number[]): Set<string> {
  const gs = new Set(grades)
  const out = new Set<string>()
  if (gs.size === 0) return out
  for (const [ch, g] of Object.entries(gradeMap)) if (gs.has(g)) out.add(ch)
  return out
}

// ---- よみの けんさ（テストで つかう） ----

const VOICED: Record<string, string> = {
  か: 'が', き: 'ぎ', く: 'ぐ', け: 'げ', こ: 'ご',
  さ: 'ざ', し: 'じ', す: 'ず', せ: 'ぜ', そ: 'ぞ',
  た: 'だ', ち: 'ぢ', つ: 'づ', て: 'で', と: 'ど',
  は: 'ば', ひ: 'び', ふ: 'ぶ', へ: 'べ', ほ: 'ぼ',
}
const HALF: Record<string, string> = { は: 'ぱ', ひ: 'ぴ', ふ: 'ぷ', へ: 'ぺ', ほ: 'ぽ' }

/** 1字の よみの 形（連濁・半濁音・促音・ち→じ の 変化つき） */
function soundVariants(r: string): string[] {
  const heads = [r]
  const first = r[0]
  if (VOICED[first]) heads.push(VOICED[first] + r.slice(1))
  if (HALF[first]) heads.push(HALF[first] + r.slice(1))
  if (first === 'ち') heads.push('じ' + r.slice(1))
  if (first === 'つ') heads.push('ず' + r.slice(1))
  const out: string[] = []
  for (const h of heads) {
    out.push(h)
    const last = h[h.length - 1]
    if (h.length > 1 && 'つちくき'.includes(last)) out.push(h.slice(0, -1) + 'っ')
  }
  return out
}

/** 1字の 小学校の よみ（送りがなの 前まで） */
function stemsOf(readings: readonly string[]): string[] {
  return [...new Set(readings.map((r) => r.split('.')[0]))]
}

/**
 * 語の よみが、漢字ごとの 小学校の よみ（readings）を つないで できるか。
 * 送りがな・かなは そのまま、漢字は readings の どれか（連濁・促音などの 音の 変化は ゆるす）。
 */
export function readingFits(surface: string, reading: string, readings: Readonly<Record<string, readonly string[]>>): boolean {
  const chars = [...surface]
  const options: string[][] = []
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]
    if (ch === REPEAT) {
      const prev = i > 0 ? readings[chars[i - 1]] : undefined
      if (!prev) return false
      options.push(stemsOf(prev).flatMap(soundVariants))
    } else if (isKanji(ch)) {
      const rs = readings[ch]
      if (!rs || rs.length === 0) return false
      options.push(stemsOf(rs).flatMap(soundVariants))
    } else {
      options.push([ch])
    }
  }
  const go = (i: number, pos: number): boolean => {
    if (i === options.length) return pos === reading.length
    return options[i].some((o) => reading.startsWith(o, pos) && go(i + 1, pos + o.length))
  }
  return go(0, 0)
}
