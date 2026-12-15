export type Species = 'seiryu' | 'byakko' | 'suzaku'
export const SPECIES: Species[] = ['seiryu', 'byakko', 'suzaku']

/** がくねんテストで敵をたおすのに要る正解数 */
export const GRADE_TEST_HITS = 6

/** 敵の残りHPを 0〜1 の割合で返す。hits 回の正解で 0 になる。 */
export function enemyHp(correct: number, hits: number): number {
  if (!(hits > 0)) return 0
  return Math.max(0, 1 - correct / hits)
}

export function battleOutcome(correct: number, hits: number): 'win' | 'flee' {
  return correct >= hits ? 'win' : 'flee'
}
