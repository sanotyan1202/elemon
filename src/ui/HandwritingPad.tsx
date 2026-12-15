import { useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import type { Point } from '../core/strokes'
import './HandwritingPad.css'

export interface HandwritingPadProps {
  guide?: string[]
  disabled?: boolean
  onSubmit(strokes: Point[][]): void
  submitLabel?: string
  /** 画面の高さに合わせて小さくする（テスト画面用） */
  compact?: boolean
}

const MIN_STEP = 0.004

const toPointsAttr = (s: readonly Point[]) => s.map((p) => `${p[0]},${p[1]}`).join(' ')

export function HandwritingPad({
  guide,
  disabled = false,
  onSubmit,
  submitLabel = 'こたえあわせ',
  compact = false,
}:HandwritingPadProps): React.JSX.Element {
  // Finished strokes live in state; the in-progress stroke is a mutable buffer
  // so a pointermove does not copy every stroke.
  const [done, setDone] = useState<Point[][]>([])
  const doneRef = useRef<Point[][]>([])
  const curRef = useRef<Point[] | null>(null)
  const activeId = useRef<number | null>(null)
  const [, setTick] = useState(0)
  const bump = () => setTick((t) => t + 1)

  const commitDone = (next: Point[][]) => {
    doneRef.current = next
    setDone(next)
  }

  const toPoint = (e: ReactPointerEvent<SVGSVGElement>): Point | null => {
    const r = e.currentTarget.getBoundingClientRect()
    if (!(r.width > 0) || !(r.height > 0)) return null
    const x = (e.clientX - r.left) / r.width
    const y = (e.clientY - r.top) / r.height
    return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null
  }

  const append = (p: Point, force: boolean): boolean => {
    const cur = curRef.current
    if (!cur) return false
    const prev = cur[cur.length - 1]
    const dist = Math.hypot(p[0] - prev[0], p[1] - prev[1])
    if (force ? dist === 0 : dist < MIN_STEP) return false
    cur.push(p)
    return true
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
    curRef.current = [p]
    bump()
  }

  const onMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.pointerId !== activeId.current) return
    const p = toPoint(e)
    if (p && append(p, false)) bump()
  }

  const onEnd = (e: ReactPointerEvent<SVGSVGElement>, isUp: boolean) => {
    if (e.pointerId !== activeId.current) return
    activeId.current = null
    const cur = curRef.current
    curRef.current = null
    if (!cur) return
    if (isUp) {
      const p = toPoint(e)
      if (p) {
        curRef.current = cur
        append(p, true)
        curRef.current = null
      }
    } else if (cur.length < 2) {
      // cancelled tap (gesture takeover / palm): drop it
      bump()
      return
    }
    commitDone([...doneRef.current, cur])
  }

  const finished = useMemo(
    () =>
      done.map((s, i) =>
        s.length === 1 ? (
          <circle key={i} className="hw-pad__dot" cx={s[0][0]} cy={s[0][1]} r={0.02} />
        ) : (
          <polyline key={i} className="hw-pad__stroke" points={toPointsAttr(s)} />
        ),
      ),
    [done],
  )

  const cur = curRef.current
  const count = done.length + (cur ? 1 : 0)
  const empty = disabled || count === 0

  return (
    <div className={compact ? 'hw-pad hw-pad--compact' : 'hw-pad'}>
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
        onLostPointerCapture={(e) => onEnd(e, false)}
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
        {finished}
        {cur &&
          (cur.length === 1 ? (
            <circle className="hw-pad__dot" cx={cur[0][0]} cy={cur[0][1]} r={0.02} />
          ) : (
            <polyline className="hw-pad__stroke" points={toPointsAttr(cur)} />
          ))}
      </svg>
      <p className="hw-pad__count">{count}かく</p>
      <div className="hw-pad__buttons">
        <button
          type="button"
          className="btn"
          disabled={empty}
          onClick={() => {
            curRef.current = null
            activeId.current = null
            commitDone([])
          }}
        >
          けす
        </button>
        <button
          type="button"
          className="btn"
          disabled={empty}
          onClick={() => {
            if (curRef.current) {
              curRef.current = null
              activeId.current = null
              bump()
            } else commitDone(doneRef.current.slice(0, -1))
          }}
        >
          もどす
        </button>
        <button
          type="button"
          className="btn primary hw-pad__submit"
          disabled={empty}
          onClick={() => onSubmit(done.map((s) => [...s]))}
        >
          {submitLabel}
        </button>
      </div>
    </div>
  )
}
