import { growthProgress } from '../core/growth'

/** formCount はその子のすがたの数（Creature.forms.length） */
export function ExpBar({ exp, formCount }: { exp: number; formCount: number }) {
  const p = growthProgress(formCount, exp)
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
