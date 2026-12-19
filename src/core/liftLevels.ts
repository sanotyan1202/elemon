import type { ArtManifest } from './art'
import { expOfLevel } from './growth'
import { appearLevels } from './habitat'
import type { GradeStages } from './stages'

/**
 * 2026-12-19 より前に つかまえた 子は Lv.1（経験値 0）から だった。
 * その子が 敵として 出る いちばん ひくい レベルより ひくい 子を、その レベルまで 上げる ぶん（id と 足す 経験値）。
 * さいしょの 3匹・わからない 子は そのまま。何回 やっても おなじ（上げたあとは 0 こ）
 */
export function liftsFor(
  m: ArtManifest,
  stages: readonly GradeStages[],
  rows: readonly { id: string; exp: number }[],
): { id: string; amount: number }[] {
  const out: { id: string; amount: number }[] = []
  for (const r of rows) {
    const c = m.byId.get(r.id)
    if (!c) continue
    const lv = appearLevels(m, stages, c)
    if (!lv) continue
    const need = expOfLevel(lv.min) - r.exp
    if (need > 0) out.push({ id: r.id, amount: need })
  }
  return out
}
