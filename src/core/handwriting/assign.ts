/**
 * Hungarian algorithm (O(n^3)) for a square cost matrix.
 * Returns r where r[i] is the column assigned to row i, minimising total cost.
 * Pure: the input is not mutated.
 * Non-finite costs (NaN, ±Infinity) are treated as NON_FINITE_COST so the loop always terminates.
 */
const NON_FINITE_COST = 1e9

export function assignMinCost(input: number[][]): number[] {
  const n = input.length
  if (n === 0) return []
  const cost = input.map((row) => row.map((x) => (Number.isFinite(x) ? x : NON_FINITE_COST)))

  // 1-indexed potentials formulation; index 0 is a sentinel.
  const u = new Array<number>(n + 1).fill(0)
  const v = new Array<number>(n + 1).fill(0)
  const p = new Array<number>(n + 1).fill(0) // p[j] = row matched to column j
  const way = new Array<number>(n + 1).fill(0)

  for (let i = 1; i <= n; i++) {
    p[0] = i
    let j0 = 0
    const minv = new Array<number>(n + 1).fill(Infinity)
    const used = new Array<boolean>(n + 1).fill(false)
    do {
      used[j0] = true
      const i0 = p[j0]
      let delta = Infinity
      let j1 = 0
      for (let j = 1; j <= n; j++) {
        if (used[j]) continue
        const cur = cost[i0 - 1][j - 1] - u[i0] - v[j]
        if (cur < minv[j]) {
          minv[j] = cur
          way[j] = j0
        }
        if (minv[j] < delta) {
          delta = minv[j]
          j1 = j
        }
      }
      for (let j = 0; j <= n; j++) {
        if (used[j]) {
          u[p[j]] += delta
          v[j] -= delta
        } else {
          minv[j] -= delta
        }
      }
      j0 = j1
    } while (p[j0] !== 0)
    do {
      const j1 = way[j0]
      p[j0] = p[j1]
      j0 = j1
    } while (j0 !== 0)
  }

  const result = new Array<number>(n).fill(0)
  for (let j = 1; j <= n; j++) result[p[j] - 1] = j - 1
  return result
}
