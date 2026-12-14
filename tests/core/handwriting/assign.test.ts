import { describe, expect, it } from 'vitest'
import { assignMinCost } from '../../../src/core/handwriting/assign'
import { seededRng } from '../../../src/core/random'

const total = (cost: number[][], r: number[]) =>
  r.reduce((s, c, i) => s + cost[i][c], 0)

function bruteMin(cost: number[][]): number {
  const n = cost.length
  const used = new Array<boolean>(n).fill(false)
  let best = Infinity
  const rec = (i: number, sum: number) => {
    if (i === n) {
      best = Math.min(best, sum)
      return
    }
    for (let j = 0; j < n; j++) {
      if (used[j]) continue
      used[j] = true
      rec(i + 1, sum + cost[i][j])
      used[j] = false
    }
  }
  rec(0, 0)
  return best
}

describe('assignMinCost', () => {
  it('solves a known 3x3', () => {
    const cost = [
      [4, 1, 3],
      [2, 0, 5],
      [3, 2, 2],
    ]
    const r = assignMinCost(cost)
    expect(total(cost, r)).toBe(5)
    expect(r).toEqual([1, 0, 2])
  })

  it('swaps when the diagonal is expensive', () => {
    const cost = [
      [9, 0, 0],
      [0, 9, 0],
      [0, 0, 9],
    ]
    const r = assignMinCost(cost)
    expect(total(cost, r)).toBe(0)
    r.forEach((c, i) => expect(c).not.toBe(i))
  })

  it('matches brute force on random 8x8 matrices', () => {
    const rng = seededRng(42)
    for (let t = 0; t < 5; t++) {
      const cost = Array.from({ length: 8 }, () =>
        Array.from({ length: 8 }, () => Math.floor(rng() * 100)),
      )
      const r = assignMinCost(cost)
      expect([...r].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
      expect(total(cost, r)).toBe(bruteMin(cost))
    }
  })

  it('handles n=0 and n=1', () => {
    expect(assignMinCost([])).toEqual([])
    expect(assignMinCost([[7]])).toEqual([0])
  })

  it('terminates and returns a permutation when costs are NaN or Infinity', () => {
    const cost = [
      [NaN, NaN, NaN],
      [1, Infinity, 2],
      [Infinity, 0, -Infinity],
    ]
    const r = assignMinCost(cost)
    expect([...r].sort((a, b) => a - b)).toEqual([0, 1, 2])
    // 有限の値どうしでは最小になる対応を選ぶ（非有限は大きな値として扱う）
    expect(r[1]).toBe(0)
    expect(r[2]).toBe(1)
  })

  it('does not mutate the input', () => {
    const cost = [
      [4, 1],
      [2, 0],
    ]
    assignMinCost(cost)
    expect(cost).toEqual([
      [4, 1],
      [2, 0],
    ])
  })
})
