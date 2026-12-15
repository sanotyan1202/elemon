import { useCallback, useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { resample } from '../core/handwriting/geometry'
import { judgeTraceStroke, nextStrokes } from '../core/handwriting/trace'
import type { KanjiStrokes, Point } from '../core/strokes'
import { useApp } from './AppContext'
import './HandwritingPad.css'
import './TracePad.css'

export interface TraceReport {
  mistakes: number
  assisted: boolean
}

export interface TracePadProps {
  model: KanjiStrokes
  onDone(r: TraceReport): void
  /** 「もういちど」を押したとき。なければ中の状態だけ最初に戻す */
  onRetry?: () => void
  /** 線が手本に重なるアニメーションの長さ（ミリ秒）。0 ですぐ重ねる */
  snapMs?: number
}

const MIN_STEP = 0.004
const MISS_FLASH_MS = 400
const AUTO_DRAW_MS = 450
const MAX_MISSES = 3

const toPointsAttr = (s: readonly Point[]) => s.map((p) => `${p[0]},${p[1]}`).join(' ')

const reducedMotion = (): boolean => {
  try {
    return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

/** 向きを表す矢じるしの位置と角度（書きはじめの少し先） */
function arrowAt(pts: readonly Point[]): { x: number; y: number; deg: number } {
  const a = pts[0]
  const b = pts[Math.min(3, pts.length - 1)]
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len = Math.hypot(dx, dy) || 1
  const ux = dx / len
  const uy = dy / len
  return { x: a[0] + ux * 0.11, y: a[1] + uy * 0.11, deg: (Math.atan2(dy, dx) * 180) / Math.PI }
}

interface Anim {
  stroke: number
  /** 見せる線 */
  pts: Point[]
}

export function TracePad({ model, onDone, onRetry, snapMs = 200 }: TracePadProps): React.JSX.Element {
  const { sound } = useApp()
  const total = model.pts.length
  const [done, setDone] = useState<number[]>([])
  const [miss, setMiss] = useState<Point[] | null>(null)
  const [anim, setAnim] = useState<Anim | null>(null)
  const [, setTick] = useState(0)
  const bump = () => setTick((t) => t + 1)

  // 判定は同期で行うので、いちばん新しい値は ref に持つ
  const doneRef = useRef<number[]>([])
  const mistakesRef = useRef(0)
  const assistedRef = useRef(false)
  const missRun = useRef<{ stroke: number; n: number }>({ stroke: -1, n: 0 })
  const curRef = useRef<Point[] | null>(null)
  const activeId = useRef<number | null>(null)
  const raf = useRef<number | null>(null)
  const missTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone

  const stopAnim = useCallback(() => {
    if (raf.current !== null) cancelAnimationFrame(raf.current)
    raf.current = null
  }, [])

  useEffect(
    () => () => {
      stopAnim()
      if (missTimer.current) clearTimeout(missTimer.current)
    },
    [stopAnim],
  )

  const finished = done.length >= total

  const complete = (stroke: number, drawn: Point[] | null) => {
    const next = [...doneRef.current, stroke]
    doneRef.current = next
    setDone(next)
    missRun.current = { stroke: -1, n: 0 }
    const target = model.pts[stroke]
    stopAnim()
    const ms = reducedMotion() ? 0 : drawn ? snapMs : snapMs === 0 ? 0 : AUTO_DRAW_MS
    if (ms > 0 && typeof requestAnimationFrame === 'function') {
      const from = drawn ? resample(drawn, target.length) : null
      const t0 = performance.now()
      const step = (now: number) => {
        const t = Math.min(1, (now - t0) / ms)
        if (t >= 1) {
          raf.current = null
          setAnim(null)
          return
        }
        const pts: Point[] = from
          ? target.map((p, i) => [from[i][0] + (p[0] - from[i][0]) * t, from[i][1] + (p[1] - from[i][1]) * t])
          : target.slice(0, Math.max(2, Math.ceil(t * target.length)))
        setAnim({ stroke, pts })
        raf.current = requestAnimationFrame(step)
      }
      setAnim({ stroke, pts: from ?? target.slice(0, 2) })
      raf.current = requestAnimationFrame(step)
    } else {
      setAnim(null)
    }
    if (next.length >= total) onDoneRef.current({ mistakes: mistakesRef.current, assisted: assistedRef.current })
  }

  const judge = (drawn: Point[]) => {
    const r = judgeTraceStroke(drawn, model, doneRef.current)
    if (r.ok) {
      sound.playSe('snap')
      complete(r.stroke, drawn)
      return
    }
    sound.playSe('strokeMiss')
    mistakesRef.current += 1
    const expected = nextStrokes(model, doneRef.current)[0]
    const run = missRun.current
    missRun.current = { stroke: expected, n: run.stroke === expected ? run.n + 1 : 1 }
    setMiss(drawn)
    if (missTimer.current) clearTimeout(missTimer.current)
    missTimer.current = setTimeout(() => setMiss(null), MISS_FLASH_MS)
    if (missRun.current.n >= MAX_MISSES && expected !== undefined) {
      assistedRef.current = true
      complete(expected, null)
    }
  }

  const toPoint = (e: ReactPointerEvent<SVGSVGElement>): Point | null => {
    const r = e.currentTarget.getBoundingClientRect()
    if (!(r.width > 0) || !(r.height > 0)) return null
    const x = (e.clientX - r.left) / r.width
    const y = (e.clientY - r.top) / r.height
    return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null
  }

  const onDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (doneRef.current.length >= total || activeId.current !== null) return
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
    const cur = curRef.current
    const p = toPoint(e)
    if (!cur || !p) return
    const prev = cur[cur.length - 1]
    if (Math.hypot(p[0] - prev[0], p[1] - prev[1]) < MIN_STEP) return
    cur.push(p)
    bump()
  }

  const onEnd = (e: ReactPointerEvent<SVGSVGElement>, isUp: boolean) => {
    if (e.pointerId !== activeId.current) return
    activeId.current = null
    const cur = curRef.current
    curRef.current = null
    if (!cur) return
    if (!isUp) {
      // 画面の取り上げ・手のひら・通知などで途切れた線は、書いたことにしない
      bump()
      return
    }
    const p = toPoint(e)
    const last = cur[cur.length - 1]
    if (p && Math.hypot(p[0] - last[0], p[1] - last[1]) > 0) cur.push(p)
    bump()
    judge(cur)
  }

  const reset = () => {
    stopAnim()
    if (missTimer.current) clearTimeout(missTimer.current)
    doneRef.current = []
    mistakesRef.current = 0
    assistedRef.current = false
    missRun.current = { stroke: -1, n: 0 }
    curRef.current = null
    activeId.current = null
    setDone([])
    setMiss(null)
    setAnim(null)
    onRetry?.()
  }

  const next = finished ? undefined : nextStrokes(model, done)[0]
  const cur = curRef.current
  const start = next !== undefined ? model.pts[next][0] : null
  const arrow = next !== undefined ? arrowAt(model.pts[next]) : null

  return (
    <div className="hw-pad tp">
      <svg
        className="hw-pad__area tp__area"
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
        <svg viewBox="0 0 109 109" width="1" height="1" className="tp__model" aria-hidden="true">
          {model.d.map((d, i) =>
            done.includes(i) ? (
              anim?.stroke === i ? null : <path key={i} d={d} className="tp__done" />
            ) : (
              <path key={i} d={d} className={i === next ? 'tp__guide tp__next' : 'tp__guide'} />
            ),
          )}
        </svg>
        {anim && <polyline className="tp__snap" points={toPointsAttr(anim.pts)} />}
        {start && arrow && (
          <g className="tp__start" aria-hidden="true">
            <circle cx={start[0]} cy={start[1]} r={0.028} />
            <path
              d="M-0.03,-0.035 L0.04,0 L-0.03,0.035 z"
              transform={`translate(${arrow.x} ${arrow.y}) rotate(${arrow.deg})`}
            />
          </g>
        )}
        {miss && <polyline className="tp__miss" points={toPointsAttr(miss)} />}
        {cur && cur.length > 1 && <polyline className="hw-pad__stroke" points={toPointsAttr(cur)} />}
        {cur && cur.length === 1 && <circle className="hw-pad__dot" cx={cur[0][0]} cy={cur[0][1]} r={0.02} />}
      </svg>
      <p className="hw-pad__count">
        {done.length}/{total}かく
      </p>
      <div className="tp__buttons">
        <button type="button" className="btn" onClick={reset}>
          もういちど
        </button>
      </div>
    </div>
  )
}
