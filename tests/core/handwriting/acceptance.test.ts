import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { judge } from '../../../src/core/handwriting/judge'
import { seededRng } from '../../../src/core/random'
import { parseStrokeSet } from '../../../src/core/strokes'
import { CHILD, distort, type DistortOptions, MILD, REALISTIC, ROUGH } from '../../handwriting/distort'

// 書きの判定は、手本の線データ（strokes-g<n>.json）がある学年すべてが対象
const set = Object.assign(
  {},
  ...[1, 2, 3, 4, 5, 6]
    .filter((g) => existsSync(`public/data/strokes-g${g}.json`))
    .map((g) => parseStrokeSet(JSON.parse(readFileSync(`public/data/strokes-g${g}.json`, 'utf8')))),
) as ReturnType<typeof parseStrokeSet>
const chars = Object.keys(set)

const pct = (x: number): string => `${(x * 100).toFixed(1)}%`

/** すべての受け入れテストを合わせた時間: 目安（超えたら警告だけ）と、失敗にする上限 */
const SOFT_BUDGET_MS = 30_000
const TIME_BUDGET_MS = 300_000

interface Check {
  pass: boolean
  msg: string
}

function correctCharCheck(o: DistortOptions, seed: number, part: 0 | 1, needOverall: number, needMin: number): Check {
  // 1 字あたり 50 通り。1〜6年で約1,000字あり、全部の字を 2 つの seed で調べると約70秒かかるので、
  // 同じゆがみ方の 2 つの seed で字を半分ずつ（並びの偶数番目・奇数番目）分け合う。
  // どの字も、ゆがみ方ごとに 1 回は 50 通りで調べられる（1 字の下限が粗くならないよう、通り数は減らさない）
  const TRIALS = 50
  const rng = seededRng(seed)
  let ok = 0
  let total = 0
  const perChar: { c: string; rate: number }[] = []
  for (const c of chars.filter((_, i) => i % 2 === part)) {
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
  return {
    pass: overall >= needOverall && worst.rate >= needMin,
    msg:
      `correct-char accept (seed ${seed}): overall ${pct(overall)} (need >= ${pct(needOverall)}), ` +
      `min ${worst.c} ${pct(worst.rate)} (need >= ${pct(needMin)}); worst: ` +
      perChar.slice(0, 6).map((p) => `${p.c} ${pct(p.rate)}`).join(', '),
  }
}

function otherCharCheck(): Check {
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
  return {
    pass: sample.length === Math.min(MAX_PAIRS, all.length) && overall >= 0.99,
    msg:
      `other-char reject: ${pct(overall)} (need >= 99%) over ${sample.length} pairs; ` +
      `accepted: ${accepted.slice(0, 15).join(', ')}`,
  }
}

const CASES: { name: string; run: () => Check }[] = [
  ...([20261214, 1103] as const).map((seed, part) => ({
    name: `accepts the correct character when written with normal wobble (MILD, seed ${seed}, half ${part + 1}/2)`,
    run: () => correctCharCheck(MILD, seed, part as 0 | 1, 0.98, 0.88),
  })),
  ...([31415, 2718] as const).map((seed, part) => ({
    name: `accepts the correct character with per-stroke size/slant changes (REALISTIC, seed ${seed}, half ${part + 1}/2)`,
    run: () => correctCharCheck(REALISTIC, seed, part as 0 | 1, 0.97, 0.88),
  })),
  ...([8128, 496] as const).map((seed, part) => ({
    name: `accepts the correct character with child-like stroke-end lengths (CHILD, seed ${seed}, half ${part + 1}/2)`,
    run: () => correctCharCheck(CHILD, seed, part as 0 | 1, 0.98, 0.88),
  })),
  // 2026-12-16『もうちょい緩く』: もっと崩した字も だいたい 〇（測定 95.6%、1 字の最低 74%）
  ...([1618, 1414] as const).map((seed, part) => ({
    name: `accepts most rough child writing (ROUGH, seed ${seed}, half ${part + 1}/2)`,
    run: () => correctCharCheck(ROUGH, seed, part as 0 | 1, 0.94, 0.6),
  })),
  {
    name: 'rejects a different character with the same stroke count (up to 2,000 sampled pairs)',
    run: otherCharCheck,
  },
]

describe('acceptance (all available stroke data, seeded distortions)', () => {
  // すべての検査をここで一度だけ実行して時間を測る（-t で一部だけ選んでも、時間の検査は全体を見る）
  const results = new Map<string, Check>()
  let elapsedMs = 0
  beforeAll(() => {
    const t0 = performance.now()
    for (const c of CASES) {
      const r = c.run()
      results.set(c.name, r)
      if (process.env.ACCEPT_LOG) appendFileSync(process.env.ACCEPT_LOG, `${r.pass ? 'PASS' : 'FAIL'} ${r.msg}\n`)
    }
    elapsedMs = performance.now() - t0
  }, 300_000)

  for (const c of CASES) {
    it(c.name, () => {
      const r = results.get(c.name)!
      expect(r.pass, r.msg).toBe(true)
    })
  }

  it('runs all acceptance checks within the time budget', () => {
    expect(results.size).toBe(CASES.length)
    // 速度は機械しだいなので、30 秒を超えたときだけ警告を出し、失敗にするのは大幅な遅れ（300 秒。ほかのアプリで 重いときも あるので 余裕を とる）だけ
    if (elapsedMs > SOFT_BUDGET_MS) console.warn(`acceptance took ${Math.round(elapsedMs)} ms (soft budget ${SOFT_BUDGET_MS} ms)`)
    expect(elapsedMs, `acceptance took ${Math.round(elapsedMs)} ms`).toBeLessThanOrEqual(TIME_BUDGET_MS)
  })
})
