import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { strokeDistance, strokeLength, resample } from '../../../src/core/handwriting/geometry'
import { judgeTraceStroke, nextStrokes } from '../../../src/core/handwriting/trace'
import { seededRng } from '../../../src/core/random'
import { parseStrokeSet } from '../../../src/core/strokes'
import { cutEnd, distortStroke, TRACE_MILD } from '../../handwriting/distortStroke'

// なぞる（書き順つき）判定は、手本の線データ（strokes-g<n>.json）がある学年すべてが対象
const set = Object.assign(
  {},
  ...[1, 2, 3, 4, 5, 6]
    .filter((g) => existsSync(`public/data/strokes-g${g}.json`))
    .map((g) => parseStrokeSet(JSON.parse(readFileSync(`public/data/strokes-g${g}.json`, 'utf8')))),
) as ReturnType<typeof parseStrokeSet>
const chars = Object.keys(set)
const pct = (x: number): string => `${(x * 100).toFixed(1)}%`

// 画の形が「次に書いてよい画」と十分ちがう（向きを問わない平均のずれがこれ以上）未記入の画だけを書き間違い役にする
const DIFFERENT_SHAPE = 0.2
// 逆向きの検査は、点・ちょんではない画（実装のしきい値とは別に決めた値）だけ
const REVERSE_TEST_MIN_LEN = 0.12
// 止める・はみ出す検査の対象（長めの画）
const CUT_MIN_LEN = 0.3

interface Check {
  pass: boolean
  msg: string
}

function worstMsg(per: { c: string; rate: number }[]): string {
  return [...per]
    .sort((a, b) => a.rate - b.rate)
    .slice(0, 6)
    .map((p) => `${p.c} ${pct(p.rate)}`)
    .join(', ')
}

function correctCheck(): Check {
  const rng = seededRng(20261215)
  const TRIALS = 8
  let ok = 0
  let total = 0
  const per: { c: string; rate: number }[] = []
  for (const c of chars) {
    const m = set[c]
    let n = 0
    let t = 0
    for (let i = 0; i < m.pts.length; i++) {
      const done = Array.from({ length: i }, (_, k) => k)
      for (let r = 0; r < TRIALS; r++) {
        const j = judgeTraceStroke(distortStroke(m.pts[i], TRACE_MILD, rng), m, done)
        if (j.ok) n++
        t++
      }
    }
    ok += n
    total += t
    per.push({ c, rate: n / t })
  }
  const overall = ok / total
  const min = Math.min(...per.map((p) => p.rate))
  return {
    pass: overall >= 0.98 && min >= 0.9,
    msg: `correct accept: overall ${pct(overall)} (need >= 98%), min ${pct(min)} (need >= 90%); worst: ${worstMsg(per)}`,
  }
}

function reversedCheck(): Check {
  const rng = seededRng(777)
  const TRIALS = 8
  let rej = 0
  let total = 0
  const bad: string[] = []
  for (const c of chars) {
    const m = set[c]
    for (let i = 0; i < m.pts.length; i++) {
      if (strokeLength(m.pts[i]) < REVERSE_TEST_MIN_LEN) continue
      const done = Array.from({ length: i }, (_, k) => k)
      for (let r = 0; r < TRIALS; r++) {
        const d = distortStroke(m.pts[i], TRACE_MILD, rng).reverse()
        const j = judgeTraceStroke(d, m, done)
        if (!j.ok) rej++
        else if (bad.length < 10) bad.push(`${c}#${i}`)
        total++
      }
    }
  }
  return {
    pass: rej / total >= 0.99,
    msg: `reversed reject: ${pct(rej / total)} over ${total} (need >= 99%); accepted: ${bad.join(', ')}`,
  }
}

/** 片側を 10〜15% 止める・はみ出す（長さ・傾き・位置のぶれに重ねる）。長めの画だけ */
function cutCheck(): Check {
  const rng = seededRng(909)
  const TRIALS = 6
  let ok = 0
  let total = 0
  const bad: string[] = []
  for (const c of chars) {
    const m = set[c]
    for (let i = 0; i < m.pts.length; i++) {
      if (strokeLength(m.pts[i]) < CUT_MIN_LEN) continue
      const done = Array.from({ length: i }, (_, k) => k)
      for (let r = 0; r < TRIALS; r++) {
        const frac = (rng() < 0.5 ? 1 : -1) * (0.1 + 0.05 * rng())
        const d = cutEnd(distortStroke(m.pts[i], TRACE_MILD, rng), frac, rng() < 0.5)
        if (judgeTraceStroke(d, m, done).ok) ok++
        else if (bad.length < 10) bad.push(`${c}#${i}`)
        total++
      }
    }
  }
  return {
    pass: ok / total >= 0.98,
    msg: `cut/overshoot accept: ${pct(ok / total)} over ${total} (need >= 98%); rejected: ${bad.join(', ')}`,
  }
}

function orderCheck(): Check {
  const rng = seededRng(4321)
  let rej = 0
  let total = 0
  const bad: string[] = []
  for (const c of chars) {
    const m = set[c]
    for (let i = 0; i < m.pts.length; i++) {
      const done = Array.from({ length: i }, (_, k) => k)
      const next = nextStrokes(m, done)
      for (let o = i + 1; o < m.pts.length; o++) {
        if (next.includes(o)) continue
        const od = resample(m.pts[o], 16)
        const differs = next.every((n) => strokeDistance(od, resample(m.pts[n], 16)) >= DIFFERENT_SHAPE)
        if (!differs) continue
        const d = distortStroke(m.pts[o], TRACE_MILD, rng)
        const j = judgeTraceStroke(d, m, done)
        if (!j.ok) rej++
        else if (bad.length < 10) bad.push(`${c}:${i}<-${o}`)
        total++
      }
    }
  }
  return {
    pass: total > 500 && rej / total >= 0.99,
    msg: `out-of-order reject: ${pct(rej / total)} over ${total} (need >= 99%); accepted: ${bad.join(', ')}`,
  }
}

describe('trace acceptance (all available stroke data, seeded per-stroke distortions)', () => {
  const results = new Map<string, Check>()
  let elapsedMs = 0
  beforeAll(() => {
    const t0 = performance.now()
    results.set('correct', correctCheck())
    results.set('reversed', reversedCheck())
    results.set('cut', cutCheck())
    results.set('order', orderCheck())
    elapsedMs = performance.now() - t0
    for (const r of results.values()) {
      console.log(r.msg)
      if (process.env.ACCEPT_LOG) appendFileSync(process.env.ACCEPT_LOG, `${r.pass ? 'PASS' : 'FAIL'} trace ${r.msg}\n`)
    }
    if (process.env.ACCEPT_LOG) appendFileSync(process.env.ACCEPT_LOG, `trace took ${Math.round(elapsedMs)} ms\n`)
  }, 120_000)

  it('accepts at least 98% of slightly distorted correct strokes (each char >= 90%)', () => {
    const r = results.get('correct')!
    expect(r.pass, r.msg).toBe(true)
  })
  it('rejects at least 99% of reversed strokes (not-short strokes only)', () => {
    const r = results.get('reversed')!
    expect(r.pass, r.msg).toBe(true)
  })
  it('accepts at least 98% of strokes that stop short or overshoot by 10-15% on one end', () => {
    const r = results.get('cut')!
    expect(r.pass, r.msg).toBe(true)
  })
  it('rejects at least 99% of strokes drawn out of order', () => {
    const r = results.get('order')!
    expect(r.pass, r.msg).toBe(true)
  })
  it('finishes within 60 seconds', () => {
    expect(elapsedMs, `took ${Math.round(elapsedMs)} ms`).toBeLessThanOrEqual(60_000)
  })
})
