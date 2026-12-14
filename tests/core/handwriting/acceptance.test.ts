import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { judge } from '../../../src/core/handwriting/judge'
import { seededRng } from '../../../src/core/random'
import { parseStrokeSet } from '../../../src/core/strokes'
import { distort, type DistortOptions, MILD, REALISTIC } from '../../handwriting/distort'

// 書きの判定は今は 1・2年（手本の線データがある学年）だけ
const set = {
  ...parseStrokeSet(JSON.parse(readFileSync('public/data/strokes-g1.json', 'utf8'))),
  ...parseStrokeSet(JSON.parse(readFileSync('public/data/strokes-g2.json', 'utf8'))),
}
const chars = Object.keys(set)

const pct = (x: number): string => `${(x * 100).toFixed(1)}%`

/** すべての受け入れテストを合わせた時間の上限 */
const TIME_BUDGET_MS = 30_000
let elapsedMs = 0
function timed(fn: () => void): () => void {
  return () => {
    const t0 = performance.now()
    try {
      fn()
    } finally {
      elapsedMs += performance.now() - t0
    }
  }
}

function correctCharCheck(o: DistortOptions, seed: number, needOverall: number, needMin: number) {
  const TRIALS = 50
  const rng = seededRng(seed)
  let ok = 0
  let total = 0
  const perChar: { c: string; rate: number }[] = []
  for (const c of chars) {
    const t = set[c].pts
    let n = 0
    for (let i = 0; i < TRIALS; i++) if (judge(distort(t, o, rng), t).ok) n++
    ok += n
    total += TRIALS
    perChar.push({ c, rate: n / TRIALS })
  }
  const overall = ok / total
  perChar.sort((a, b) => a.rate - b.rate)
  const worst = perChar[0]
  const msg =
    `correct-char accept (seed ${seed}): overall ${pct(overall)} (need >= ${pct(needOverall)}), ` +
    `min ${worst.c} ${pct(worst.rate)} (need >= ${pct(needMin)}); worst: ` +
    perChar.slice(0, 6).map((p) => `${p.c} ${pct(p.rate)}`).join(', ')
  expect(overall >= needOverall && worst.rate >= needMin, msg).toBe(true)
}

describe('acceptance (grades 1-2 stroke data, seeded distortions)', () => {
  for (const seed of [20261214, 1103, 777]) {
    it(
      `accepts the correct character when written with normal wobble (MILD, seed ${seed})`,
      timed(() => correctCharCheck(MILD, seed, 0.98, 0.88)),
    )
  }

  for (const seed of [31415, 2718, 1618]) {
    it(
      `accepts the correct character with per-stroke size/slant changes (REALISTIC, seed ${seed})`,
      timed(() => correctCharCheck(REALISTIC, seed, 0.97, 0.88)),
    )
  }

  it(
    'rejects a different character with the same stroke count (up to 2,000 sampled pairs)',
    timed(() => {
      const MAX_PAIRS = 2000
      const VARIANTS = 2
      const all: [string, string][] = []
      for (const a of chars)
        for (const b of chars) if (a !== b && set[a].pts.length === set[b].pts.length) all.push([a, b])
      const rng = seededRng(4242)
      // 決まった乱数で並べ替えて先頭を取る（Fisher-Yates）
      for (let i = all.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1))
        ;[all[i], all[j]] = [all[j], all[i]]
      }
      const sample = all.slice(0, MAX_PAIRS)
      let rejected = 0
      let total = 0
      const accepted: string[] = []
      for (const [a, b] of sample) {
        // a の手本を書いた → b として判定
        const inputs = [set[a].pts]
        for (let i = 0; i < VARIANTS; i++) inputs.push(distort(set[a].pts, MILD, rng))
        for (const d of inputs) {
          if (!judge(d, set[b].pts).ok) rejected++
          else accepted.push(`${a}->${b}`)
          total++
        }
      }
      const overall = rejected / total
      const msg =
        `other-char reject: ${pct(overall)} (need >= 99%) over ${sample.length} pairs; ` +
        `accepted: ${accepted.slice(0, 15).join(', ')}`
      expect(sample.length).toBe(Math.min(MAX_PAIRS, all.length))
      expect(overall >= 0.99, msg).toBe(true)
    }),
  )

  it('runs all acceptance checks within the time budget', () => {
    expect(elapsedMs, `acceptance took ${Math.round(elapsedMs)} ms`).toBeLessThanOrEqual(TIME_BUDGET_MS)
  })
})
