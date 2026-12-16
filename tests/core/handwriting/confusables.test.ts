import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { judge } from '../../../src/core/handwriting/judge'
import { seededRng } from '../../../src/core/random'
import { parseStrokeSet } from '../../../src/core/strokes'
import { distort, MILD } from '../../handwriting/distort'

// 書きの判定は今は 1・2年（手本の線データがある学年）だけ
const set = {
  ...parseStrokeSet(JSON.parse(readFileSync('public/data/strokes-g1.json', 'utf8'))),
  ...parseStrokeSet(JSON.parse(readFileSync('public/data/strokes-g2.json', 'utf8'))),
}
const master = JSON.parse(readFileSync('data/source/kanji-master.json', 'utf8')) as {
  char: string
  strokeCount: number
}[]
const pairs = JSON.parse(readFileSync('data/source/confusables.json', 'utf8')) as [string, string][]

const pct = (x: number): string => `${(x * 100).toFixed(1)}%`

describe('confusables.json', () => {
  it('lists pairs of different kanji with the same stroke count that have stroke data', () => {
    expect(pairs.length).toBeGreaterThan(0)
    const strokeCount = new Map(master.map((k) => [k.char, k.strokeCount]))
    for (const [a, b] of pairs) {
      expect(a, `${a}${b}`).not.toBe(b)
      for (const c of [a, b]) {
        expect(strokeCount.has(c), `${c} is in kanji-master`).toBe(true)
        expect(set[c], `${c} has stroke data`).toBeDefined()
        expect(set[c].pts.length, `${c} stroke count`).toBe(strokeCount.get(c))
      }
      expect(strokeCount.get(a), `${a}${b} same stroke count`).toBe(strokeCount.get(b))
    }
  })
})

/**
 * 1 つの向きにつき、手本そのもの + MILD 99 通り = 100 通りを相手の字として判定し、✕ の割合を見る。
 * 下限 75%: 判定は「正しい字を〇にする」を最優先にしている（子どもらしい端の長さのぶれ CHILD を
 * 受け入れるため、重心と広がりで字をそろえる）。そのぶん似た字の区別はゆるくなるので、
 * 似た字の下限はこの方針のもとで受け入れた値として 75% にしている（記録:
 * .superpowers/sdd/2026-12-14-kanzy-3-full-data/task-11-report.md）。
 * 2026-12-16: ユーザーの『もうちょい緩く』で 判定を ゆるめ、右→古 が 76→71%、貝→見 79→76%、力→刀 84→76% に
 * 下がったので、下限を 70% にした（記録: src/core/handwriting/config.ts）。
 */
const SAMPLES = 100
const MIN_REJECT = 0.7

describe(`look-alike kanji are told apart (template + ${SAMPLES - 1} MILD each way)`, () => {
  for (const [a, b] of pairs) {
    for (const [x, y] of [
      [a, b],
      [b, a],
    ]) {
      it(`rejects ${x} written for ${y} at least ${MIN_REJECT * 100}% of the time`, () => {
        // 組ごと・向きごとに決まった乱数（他の組を足し引きしても結果が変わらない）
        const rng = seededRng(7000 + x.codePointAt(0)! * 31 + y.codePointAt(0)!)
        const inputs = [set[x].pts]
        while (inputs.length < SAMPLES) inputs.push(distort(set[x].pts, MILD, rng))
        const rejected = inputs.filter((d) => !judge(d, set[y].pts).ok).length
        const rate = rejected / inputs.length
        const msg = `${x}->${y} rejected ${rejected}/${inputs.length} (${pct(rate)}, need >= ${pct(MIN_REJECT)})`
        expect(rate >= MIN_REJECT, msg).toBe(true)
      })
    }
  }
})
