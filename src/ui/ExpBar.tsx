import type { CreatureKind } from '../core/art'
import { growthProgress } from '../core/growth'

export function ExpBar({ exp, kind = 'starter' }: { exp: number; kind?: CreatureKind }) {
  const p = growthProgress(kind, exp)
  const percent = Math.round(p.ratio * 100)
  return (
    <div className="exp-bar">
      <p className="monster-level">Lv.{p.level}</p>
      <div className="exp-track" role="progressbar" aria-label="しんかまでの けいけんち" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <div className="exp-fill" style={{ width: `${percent}%` }} />
      </div>
      <p className="exp-note">{p.toNextForm === null ? 'さいごの すがた' : `しんかまで あと ${p.toNextForm} けいけんち`}</p>
    </div>
  )
}
