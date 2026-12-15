import { levelProgress } from '../core/growth'

/** レベルと、つぎの レベルまでの バー（しんかする レベルは 見せない） */
export function ExpBar({ exp }: { exp: number }) {
  const p = levelProgress(exp)
  const percent = Math.round(p.ratio * 100)
  return (
    <div className="exp-bar">
      <p className="monster-level">Lv.{p.level}</p>
      <div className="exp-track" role="progressbar" aria-label="つぎの レベルまでの けいけんち" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <div className="exp-fill" style={{ width: `${percent}%` }} />
      </div>
      <p className="exp-note">{`つぎの レベルまで あと ${p.toNextLevel} けいけんち`}</p>
    </div>
  )
}
