// @vitest-environment node
// 地の文の 印 `{漢字|よみ}` を ぜんぶ しらべる: 小学校の 漢字だけ・小学校の よみだけ。
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { codeStrings } from '../../scripts/lib/font-chars.mjs'
import { annotationsOf, plainText, readingFits } from '../../src/core/kanjiText'

/** 小学校で ならう 熟字訓など（1字ずつの よみでは 説明できない 語）。つかう ものだけ */
const JUKUJIKUN: Record<string, string> = {
  今日: 'きょう',
  大人: 'おとな',
  一人: 'ひとり',
  二人: 'ふたり',
  上手: 'じょうず',
  下手: 'へた',
  明日: 'あした',
  友達: 'ともだち',
  真っ赤: 'まっか',
  真っ白: 'まっしろ',
  真っ黒: 'まっくろ',
  真っ青: 'まっさお',
}

const gradeMap = JSON.parse(readFileSync('public/data/kanji-grades.json', 'utf8')) as Record<string, number>
const readings: Record<string, string[]> = {}
for (let g = 1; g <= 6; g++) {
  const data = JSON.parse(readFileSync(`public/data/grade${g}.json`, 'utf8')) as { kanji: { char: string; readings: string[] }[] }
  // extraReadings（クイズに 出さない よみ）は つかわない
  for (const k of data.kanji) readings[k.char] = k.readings
}

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name)
    if (e.isDirectory()) return walk(p)
    return /\.tsx?$/.test(e.name) ? [p] : []
  })

interface Found {
  where: string
  text: string
}

function collect(): Found[] {
  const out: Found[] = []
  for (const f of walk('src')) {
    for (const s of codeStrings(readFileSync(f, 'utf8'), f) as string[]) if (s.includes('|')) out.push({ where: f, text: s })
  }
  const m = JSON.parse(readFileSync('public/art/art-manifest.json', 'utf8'))
  for (const c of m.creatures) {
    if (c.description) out.push({ where: `${c.id}.description`, text: c.description })
    for (const n of c.evolveNotes ?? []) out.push({ where: `${c.id}.evolveNotes`, text: n })
  }
  for (const [k, a] of Object.entries<any>(m.areas ?? {})) out.push({ where: `areas.${k}`, text: a.name })
  return out
}

const HAN = /\p{Script=Han}/u
const KANA_ONLY = /^[ぁ-ゟ゠-ヿー]+$/u

describe('kanji marks in the screen text', () => {
  const found = collect()
  const marks = found.flatMap((f) => annotationsOf(f.text).map((a) => ({ ...a, where: f.where })))

  it('there are marks to check', () => {
    expect(marks.length).toBeGreaterThan(100)
  })

  it('every marked word uses only elementary-school kanji', () => {
    const bad = marks.filter((a) => [...a.surface].some((ch) => ch !== '々' && HAN.test(ch) && !gradeMap[ch]))
    expect(bad).toEqual([])
  })

  it('every reading is kana, and the word has a kanji', () => {
    const bad = marks.filter((a) => !KANA_ONLY.test(a.reading) || !HAN.test(a.surface))
    expect(bad).toEqual([])
  })

  it('every reading is made of school readings (on / kun) of its kanji', () => {
    const bad = marks.filter((a) => JUKUJIKUN[a.surface] !== a.reading && !readingFits(a.surface, a.reading, readings))
    expect(bad).toEqual([])
  })

  it('no broken marks (a { or | left after taking the marks out)', () => {
    const bad = found.filter((f) => /[{}|]/.test(plainText(f.text)) && annotationsOf(f.text).length > 0)
    expect(bad).toEqual([])
  })

  it('no kanji outside the marks in the art text (it is shown to kids who have not learned it)', () => {
    const art = found.filter((f) => !f.where.startsWith('src'))
    const bad = art.filter((f) => HAN.test(plainText(f.text)))
    expect(bad).toEqual([])
  })
})
