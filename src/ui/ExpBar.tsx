import { expProgress, levelOfExp } from '../core/exp'

export function ExpBar({ exp }: { exp: number }) {
  const p = expProgress(exp)
  const percent = Math.round(p.ratio * 100)
  return (
    <div className="exp-bar">
      <p className="monster-level">Lv.{levelOfExp(exp)}</p>
      <div className="exp-track" role="progressbar" aria-label="しんかまでの けいけんち" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <div className="exp-fill" style={{ width: `${percent}%` }} />
      </div>
      <p className="exp-note">{p.remaining === null ? 'さいごの すがた' : `しんかまで あと ${p.remaining} けいけんち`}</p>
    </div>
  )
}
