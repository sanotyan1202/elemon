import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { judge } from '../../../src/core/handwriting/judge'
import { seededRng } from '../../../src/core/random'
import { parseStrokeSet } from '../../../src/core/strokes'
import { distort, type DistortOptions, MILD, REALISTIC } from '../../handwriting/distort'

const set = parseStrokeSet(JSON.parse(readFileSync('public/data/strokes-g1.json', 'utf8')))
const chars = Object.keys(set)

const pct = (x: number): string => `${(x * 100).toFixed(1)}%`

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
    `correct-char accept: overall ${pct(overall)} (need >= ${pct(needOverall)}), ` +
    `min ${worst.c} ${pct(worst.rate)} (need >= ${pct(needMin)}); worst: ` +
    perChar.slice(0, 6).map((p) => `${p.c} ${pct(p.rate)}`).join(', ')
  expect(overall >= needOverall && worst.rate >= needMin, msg).toBe(true)
}

describe('acceptance (strokes-g1.json, seeded distortions)', () => {
  it('accepts the correct character when written with normal wobble (MILD)', () => {
    correctCharCheck(MILD, 20261214, 0.98, 0.9)
  })

  it('accepts the correct character with per-stroke size/slant changes (REALISTIC)', () => {
    correctCharCheck(REALISTIC, 31415, 0.97, 0.88)
  })

  it('rejects a different character with the same stroke count', () => {
    const VARIANTS = 5
    const rng = seededRng(4242)
    let rejected = 0
    let total = 0
    const perPair: { pair: string; rate: number }[] = []
    for (const a of chars) {
      for (const b of chars) {
        if (a === b || set[a].pts.length !== set[b].pts.length) continue
        // a の手本を書いた → b として判定
        const inputs = [set[a].pts]
        for (let i = 0; i < VARIANTS; i++) inputs.push(distort(set[a].pts, MILD, rng))
        let n = 0
        for (const d of inputs) if (!judge(d, set[b].pts).ok) n++
        rejected += n
        total += inputs.length
        perPair.push({ pair: `${a}->${b}`, rate: n / inputs.length })
      }
    }
    const overall = rejected / total
    perPair.sort((x, y) => x.rate - y.rate)
    const msg =
      `other-char reject: overall ${pct(overall)} (need >= 90%) over ${perPair.length} pairs; ` +
      `hardest: ` +
      perPair.slice(0, 10).map((p) => `${p.pair} ${pct(p.rate)}`).join(', ')
    expect(perPair.length).toBeGreaterThan(0)
    expect(overall >= 0.9, msg).toBe(true)
  })
})
