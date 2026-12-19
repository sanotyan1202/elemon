import { useEffect, useMemo, useRef, useState } from 'react'
import { expOfLevel, expToNext, levelOfExp, levelProgress } from '../core/growth'
import { useKanjiText } from './KanjiText'

/** ぜんぶで この時間（ms）を こえない。レベルが 上がるほど ながく、3秒で 頭打ち */
const BASE_MS = 1200
const PER_LEVEL_MS = 600
const MAX_MS = 3000
/** レベルアップで バーが 100% で とまる時間（ms） */
const HOLD_MS = 300

interface Plan {
  from: number
  to: number
  gain: number
  startLevel: number
  levels: number
  /** バーを うごかす時間（ms） */
  fillMs: number
  holdMs: number
  /** i 番めの レベルアップに とどく ところ（0〜1、イーズアウトの前の進み具合） */
  stops: number[]
}

const easeOut = (u: number) => 1 - (1 - u) * (1 - u)

export function planExp(fromExp: number, toExp: number): Plan {
  const from = Math.max(0, Math.floor(fromExp))
  const to = Math.max(from, Math.floor(toExp))
  const gain = to - from
  const startLevel = levelOfExp(from)
  const levels = levelOfExp(to) - startLevel
  const total = Math.min(MAX_MS, BASE_MS + PER_LEVEL_MS * levels)
  const holdMs = levels > 0 ? Math.min(HOLD_MS, total / (levels * 4)) : 0
  const stops = Array.from({ length: levels }, (_, i) => {
    const boundary = expOfLevel(startLevel + i + 1)
    return 1 - Math.sqrt(1 - (boundary - from) / gain)
  })
  return { from, to, gain, startLevel, levels, fillMs: total - holdMs * levels, holdMs, stops }
}

export interface ExpFrame {
  level: number
  /** 0〜1 */
  ratio: number
  toNextLevel: number
  /** ここまでに 数えた ＋N */
  gained: number
  /** とどいた レベルアップの数 */
  ups: number
  /** レベルアップで 100% に とまっている */
  holding: boolean
  done: boolean
}

function finalFrame(p: Plan): ExpFrame {
  const pr = levelProgress(p.to)
  return { level: pr.level, ratio: pr.ratio, toNextLevel: pr.toNextLevel, gained: p.gain, ups: p.levels, holding: false, done: true }
}

/** はじめから t ms たったときの バーのようす */
export function frameAt(p: Plan, t: number): ExpFrame {
  if (p.gain <= 0) return finalFrame(p)
  let rem = Math.max(0, t)
  let u0 = 0
  for (let i = 0; i <= p.levels; i++) {
    const u1 = i < p.levels ? p.stops[i] : 1
    const dur = p.fillMs * (u1 - u0)
    if (rem < dur) return running(p, u0 + (dur > 0 ? rem / p.fillMs : 0), i, false)
    rem -= dur
    u0 = u1
    if (i < p.levels) {
      if (rem < p.holdMs) return running(p, u1, i, true)
      rem -= p.holdMs
    }
  }
  return finalFrame(p)
}

function running(p: Plan, u: number, ups: number, holding: boolean): ExpFrame {
  const exp = p.from + p.gain * easeOut(Math.min(1, u))
  const gained = Math.min(p.gain, Math.round(exp - p.from))
  if (holding) {
    // 100% の ところで とまる。レベルは まだ 上がらない
    return { level: p.startLevel + ups, ratio: 1, toNextLevel: 0, gained, ups: ups + 1, holding: true, done: false }
  }
  const level = p.startLevel + ups
  const need = expToNext(level)
  const into = Math.min(need - 0.001, Math.max(0, exp - expOfLevel(level)))
  return { level, ratio: into / need, toNextLevel: need - Math.floor(into), gained, ups, holding: false, done: false }
}

function prefersReducedMotion(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

function useExpAnimation(plan: Plan, animate: boolean, delayMs: number, onLevelUp?: (from: number, to: number) => void, onDone?: () => void): ExpFrame {
  const reduced = useMemo(() => prefersReducedMotion(), [])
  const moves = animate && !reduced && plan.gain > 0
  const [frame, setFrame] = useState<ExpFrame>(() => (moves ? frameAt(plan, 0) : finalFrame(plan)))
  // 呼び出し側の関数は 毎回 新しいので、最新のものを ref に持つ
  const cb = useRef({ onLevelUp, onDone })
  cb.current = { onLevelUp, onDone }

  useEffect(() => {
    if (!animate) return
    if (!moves) {
      // うごかさない（へらしたい人）：さいごの すがたに とんで、音だけ 1回
      setFrame(finalFrame(plan))
      if (plan.levels > 0) cb.current.onLevelUp?.(plan.startLevel, plan.startLevel + plan.levels)
      cb.current.onDone?.()
      return
    }
    let raf = 0
    let start: number | null = null
    let fired = 0
    const tick = (ts: number) => {
      if (start === null) start = ts + delayMs
      const f = frameAt(plan, ts - start)
      while (fired < f.ups) {
        fired += 1
        cb.current.onLevelUp?.(plan.startLevel + fired - 1, plan.startLevel + fired)
      }
      setFrame(f)
      if (f.done) {
        cb.current.onDone?.()
        return
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [plan, animate, moves, delayMs])

  return frame
}

interface Props {
  /** 今の けいけんち（アニメーションするときは、ふえたあと） */
  exp: number
  /** これを 渡すと、ここから exp まで バーが のびる */
  fromExp?: number
  /** バーの上に出す 名前 */
  name?: string
  /** 「＋N けいけんち」を 出す（fromExp と いっしょに） */
  showGain?: boolean
  /** のびはじめるまで まつ時間（ms）。ほかの 演出の あとに したいとき */
  delayMs?: number
  /** レベルが 1つ 上がるごとに 1回（うごかさないときは 全部 まとめて 1回） */
  onLevelUp?: (from: number, to: number) => void
  /** バーが とまったとき 1回 */
  onDone?: () => void
}

/** レベルと、つぎの レベルまでの バー（しんかする レベルは 見せない） */
export function ExpBar({ exp, fromExp, name, showGain = false, delayMs = 0, onLevelUp, onDone }: Props) {
  const animate = fromExp !== undefined
  const plan = useMemo(() => planExp(animate ? fromExp : exp, exp), [animate, fromExp, exp])
  const f = useExpAnimation(plan, animate, delayMs, onLevelUp, onDone)
  const t = useKanjiText()
  const percent = Math.round(f.ratio * 100)
  const leveled = animate && plan.levels > 0
  const range = leveled ? { a: plan.startLevel, b: plan.startLevel + plan.levels } : null
  // とちゅうは いま とどいた レベルアップ、おわったら ぜんぶ まとめて
  const pop = range && f.ups > 0 ? (f.done ? range : { a: plan.startLevel + f.ups - 1, b: plan.startLevel + f.ups }) : null
  const gain = showGain && animate && plan.gain > 0
  return (
    <div className={`exp-bar${animate ? ' exp-bar--gain' : ''}${f.holding ? ' exp-bar--flash' : ''}`}>
      {(name || gain) && (
        <div className="exp-bar__head">
          <p className="exp-bar__name">{name}</p>
          <p className="monster-level">Lv.{f.level}</p>
          {gain && (
            <p className="exp-gain" aria-hidden="true">
              <span>＋</span>
              <b>{f.gained}</b>
              <span>{t(' {経験値|けいけんち}')}</span>
            </p>
          )}
        </div>
      )}
      {!(name || gain) && <p className="monster-level">Lv.{f.level}</p>}
      <div className="exp-track" role="progressbar" aria-label="つぎの レベルまでの けいけんち" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <div className="exp-fill" style={{ width: `${percent}%` }} />
      </div>
      <p className="exp-note">{t(`{次|つぎ}の レベルまで あと ${f.toNextLevel} {経験値|けいけんち}`)}</p>
      {gain && <span className="exp-sr">{t(`＋${plan.gain} {経験値|けいけんち}`)}</span>}
      {range && <span className="exp-sr" role="status">{`レベルアップ！ Lv.${range.a} → Lv.${range.b}`}</span>}
      {pop && (
        <p className="exp-pop" aria-hidden="true" key={`${pop.a}-${pop.b}`}>
          <span>レベルアップ！ </span>Lv.<b>{pop.a}</b> → Lv.<b>{pop.b}</b>
        </p>
      )}
    </div>
  )
}
