import type { ArtManifest } from './art'
import { expOfLevel } from './growth'
import { appearLevels } from './habitat'
import { enemyLevelOf, type GradeStages } from './stages'

/** つかまえた 時刻の すぐ前の バトルを「つかまえた バトル」と みなす はんい（ms） */
export const CATCH_MATCH_MS = 10 * 60_000

/** なかまの 記録（つかまえた 日時つき） */
export interface LiftRow {
  id: string
  exp: number
  firstCaughtAt?: number | null
}
/** バトルの 記録（いつ・どの ステージ／ボス） */
export interface LiftRecord {
  at: number
  stageId?: string
}

/**
 * その子を つかまえた ときの 敵の レベル。
 * つかまえた 時刻の すぐ前（CATCH_MATCH_MS いない）の バトルの ステージ／ボスの レベルが、
 * その子の 出る はんいに 入っていれば それ。わからなければ 出る いちばん ひくい レベル
 */
export function caughtLevel(
  m: ArtManifest,
  stages: readonly GradeStages[],
  row: LiftRow,
  records: readonly LiftRecord[],
): number | null {
  const c = m.byId.get(row.id)
  if (!c) return null
  const range = appearLevels(m, stages, c)
  if (!range) return null
  const t = row.firstCaughtAt
  if (typeof t === 'number' && t > 0) {
    let best: LiftRecord | null = null
    for (const r of records) {
      if (!r.stageId || r.at > t || t - r.at > CATCH_MATCH_MS) continue
      if (!best || r.at > best.at) best = r
    }
    const lv = best ? enemyLevelOf(stages as GradeStages[], best.stageId!) : null
    if (lv !== null && lv >= range.min && lv <= range.max) return lv
  }
  return range.min
}

/**
 * 2026-12-19 より前に つかまえた 子は Lv.1（経験値 0）から だった。
 * つかまえた ときの レベル（caughtLevel）より ひくい 子を、その レベルまで 上げる ぶん（id と 足す 経験値）。
 * さいしょの 3匹・わからない 子・もう たかい 子は そのまま。何回 やっても おなじ（上げたあとは 0 こ）
 */
export function liftsFor(
  m: ArtManifest,
  stages: readonly GradeStages[],
  rows: readonly LiftRow[],
  records: readonly LiftRecord[] = [],
): { id: string; amount: number }[] {
  const out: { id: string; amount: number }[] = []
  for (const r of rows) {
    const lv = caughtLevel(m, stages, r, records)
    if (lv === null) continue
    const need = expOfLevel(lv) - r.exp
    if (need > 0) out.push({ id: r.id, amount: need })
  }
  return out
}
