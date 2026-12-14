import type { Grade } from '../core/types'

export function parseGrade(v: string | undefined): Grade | null {
  const n = Number(v)
  return Number.isInteger(n) && n >= 1 && n <= 6 ? (n as Grade) : null
}
