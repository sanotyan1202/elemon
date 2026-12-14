import { useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import type { Point } from '../core/strokes'
import './HandwritingPad.css'

export interface HandwritingPadProps {
  guide?: string[]
  disabled?: boolean
  onSubmit(strokes: Point[][]): void
  submitLabel?: string
}

const MIN_STEP = 0.004

export function HandwritingPad({
  guide,
  disabled = false,
  onSubmit,
  submitLabel = 'こたえあわせ',
}: HandwritingPadProps): React.JSX.Element {
  const [strokes, setStrokes] = useState<Point[][]>([])
  const strokesRef = useRef<Point[][]>([])
  const activeId = useRef<number | null>(null)

  const commit = (next: Point[][]) => {
    strokesRef.current = next
    setStrokes(next)
  }

  const toPoint = (e: ReactPointerEvent<SVGSVGElement>): Point | null => {
    const r = e.currentTarget.getBoundingClientRect()
    if (!(r.width > 0) || !(r.height > 0)) return null
    const x = (e.clientX - r.left) / r.width
    const y = (e.clientY - r.top) / r.height
    return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null
  }

  const append = (p: Point, force: boolean) => {
    const cur = strokesRef.current
    const last = cur[cur.length - 1]
    const prev = last[last.length - 1]
    const dist = Math.hypot(p[0] - prev[0], p[1] - prev[1])
    if (force ? dist === 0 : dist < MIN_STEP) return
    commit([...cur.slice(0, -1), [...last, p]])
  }

  const onDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (disabled || activeId.current !== null) return
    const p = toPoint(e)
    if (!p) return
    activeId.current = e.pointerId
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId)
    } catch {
      // capture is best-effort (e.g. synthetic pointers)
    }
    commit([...strokesRef.current, [p]])
  }

  const onMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.pointerId !== activeId.current) return
    const p = toPoint(e)
    if (p) append(p, false)
  }

  const onEnd = (e: ReactPointerEvent<SVGSVGElement>, isUp: boolean) => {
    if (e.pointerId !== activeId.current) return
    activeId.current = null
    if (!isUp) return
    const p = toPoint(e)
    if (p) {
      // activeId was cleared, but the stroke is still the last one
      append(p, true)
    }
  }

  const count = strokes.length
  const empty = disabled || count === 0

  return (
    <div className="hw-pad">
      <svg
        className="hw-pad__area"
        viewBox="0 0 1 1"
        role="img"
        aria-label="かく ところ"
        style={{ touchAction: 'none' }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={(e) => onEnd(e, true)}
        onPointerCancel={(e) => onEnd(e, false)}
      >
        <line x1="0.5" y1="0" x2="0.5" y2="1" className="hw-pad__axis" />
        <line x1="0" y1="0.5" x2="1" y2="0.5" className="hw-pad__axis" />
        {guide && (
          <svg viewBox="0 0 109 109" width="1" height="1" className="hw-pad__guide" aria-hidden="true">
            {guide.map((d, i) => (
              <path key={i} d={d} />
            ))}
          </svg>
        )}
        {strokes.map((s, i) => (
          <polyline key={i} className="hw-pad__stroke" points={s.map((p) => `${p[0]},${p[1]}`).join(' ')} />
        ))}
        {strokes.map((s, i) =>
          s.length === 1 ? <circle key={`d${i}`} className="hw-pad__dot" cx={s[0][0]} cy={s[0][1]} r={0.02} /> : null,
        )}
      </svg>
      <p className="hw-pad__count">{count}かく</p>
      <div className="hw-pad__buttons">
        <button type="button" className="btn" disabled={empty} onClick={() => commit([])}>
          けす
        </button>
        <button type="button" className="btn" disabled={empty} onClick={() => commit(strokesRef.current.slice(0, -1))}>
          ひとつもどす
        </button>
        <button type="button" className="btn" disabled={empty} onClick={() => onSubmit(strokes)}>
          {submitLabel}
        </button>
      </div>
    </div>
  )
}
