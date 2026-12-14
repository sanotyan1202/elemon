import type { Grade } from './types'

/** 学年ごとに非同期ロードの結果（Promise）を使い回す。失敗した Promise は捨てて次回やり直す。 */
export function memoByGrade<T>(load: (g: Grade) => Promise<T>): (g: Grade) => Promise<T> {
  const cache = new Map<Grade, Promise<T>>()
  return (g) => {
    const hit = cache.get(g)
    if (hit) return hit
    const p = load(g)
    cache.set(g, p)
    p.catch(() => {
      if (cache.get(g) === p) cache.delete(g)
    })
    return p
  }
}
