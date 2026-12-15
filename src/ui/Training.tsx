import type { CSSProperties } from 'react'
import type { ArtEntry } from '../core/art'
import { MonsterImage } from './MonsterImage'
import './Training.css'

/** じゅんびで 1字おわるごとの うごき: たべる・ダンベル・はしる・パンチ */
export type TrainingAction = 'eat' | 'lift' | 'run' | 'punch'

/** たべる と きたえる を かわりばんこに */
const ACTIONS: TrainingAction[] = ['eat', 'lift', 'eat', 'run', 'eat', 'punch']
const FOODS = ['🍙', '🍖', '🍎']

/** その字（0始まり）で する うごき */
export const trainingAction = (index: number): TrainingAction => ACTIONS[index % ACTIONS.length]

/** うごきに つかう もの（たべものは じゅんばんに かわる） */
export function trainingItem(action: TrainingAction, index: number): string {
  if (action === 'eat') return FOODS[Math.floor(index / 2) % FOODS.length]
  if (action === 'lift') return '🏋'
  if (action === 'punch') return '💥'
  return '💨'
}

export interface TrainingProps {
  art: ArtEntry
  facing?: 'right' | 'left'
  /** 今の字の なぞりが おわった字の番号（0始まり）。まだなら null */
  doneIndex: number | null
  /** 今の字が せいこうしたか（まだなら null） */
  success: boolean | null
  /** せいこうしたときの けいけんち */
  gain: number
  /** これまでの せいこう の数。多いほどオーラが大きい */
  aura?: number
  /** うしろの 背景の 絵（URL）。あれば inline で background-image に する */
  bg?: string
}

/** ダンベル（絵文字は 端末で 小さく見えるので 絵で かく） */
const Dumbbell = () => (
  <svg className="training__dumbbell" viewBox="0 0 72 24" width="72" height="24" aria-hidden="true">
    <rect x="10" y="10" width="52" height="4" rx="2" fill="#cbd5e1" />
    <rect x="4" y="2" width="8" height="20" rx="2" fill="#ef4444" />
    <rect x="12" y="5" width="5" height="14" rx="2" fill="#f87171" />
    <rect x="60" y="2" width="8" height="20" rx="2" fill="#ef4444" />
    <rect x="55" y="5" width="5" height="14" rx="2" fill="#f87171" />
  </svg>
)

const SPARKS = [0, 1, 2, 3]
const DASHES = [0, 1, 2]

/** じゅんびの画面の なかま。1字おわるごとに たべたり きたえたりする（CSS だけ） */
export function Training({ art, facing = 'right', doneIndex, success, gain, aura = 0, bg }: TrainingProps) {
  const action = doneIndex === null ? null : trainingAction(doneIndex)
  const style = { '--aura': 1 + Math.min(aura, 10) * 0.06, ...(bg ? { backgroundImage: `url(${bg})` } : {}) } as CSSProperties
  const key = doneIndex ?? -1
  return (
    <div className={`training${action ? ` training--${action}` : ''}`} style={style} data-action={action ?? 'idle'}>
      <span className="training__glow" />
      {action && (
        <span key={key} className="training__fx" aria-hidden="true">
          <span className="training__item">{action === 'lift' ? <Dumbbell /> : trainingItem(action, key)}</span>
          {action === 'run' && DASHES.map((i) => <span key={i} className="training__dash" style={{ '--i': i } as CSSProperties} />)}
          {(action === 'punch' || action === 'lift') &&
            SPARKS.map((i) => <span key={i} className="training__spark" style={{ '--a': `${i * 90 + 45}deg` } as CSSProperties} />)}
        </span>
      )}
      <span key={`m${key}`} className="training__monster">
        <MonsterImage art={art} facing={facing} />
      </span>
      {success !== null && (
        <span key={`g${key}`} className={success ? 'training__gain' : 'training__gain training__gain--try'}>
          {success ? `＋${gain}` : 'がんばった！'}
        </span>
      )}
    </div>
  )
}

const FEAST_ITEMS = ['🍙', '🍖', '🍎', '🏋', '🍙', '🍎', '🍖', '💪', '🍙', '⭐']
const FEAST_TITLE = { 1: 'おやつ タイム', 2: 'ごはん タイム', 3: 'ごちそう パーティー！' } as const

/** じゅんびの けっかの しめくくり。せいこうが 多いほど にぎやか */
export function Feast({ successes, tier }: { successes: number; tier: 1 | 2 | 3 }) {
  const n = Math.min(Math.max(0, successes), FEAST_ITEMS.length * 2)
  if (n === 0) return null
  return (
    <div className={`feast feast--t${tier}`} data-tier={tier} aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <span
          key={i}
          className="feast__item"
          style={{ '--x': `${((i * 37) % 90) + 5}%`, '--d': `${(i % 10) * 0.12}s` } as CSSProperties}
        >
          {FEAST_ITEMS[i % FEAST_ITEMS.length]}
        </span>
      ))}
      <span className="feast__title">{FEAST_TITLE[tier]}</span>
    </div>
  )
}
