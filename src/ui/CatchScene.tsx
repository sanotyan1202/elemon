import { useEffect, useRef, useState } from 'react'
import type { ArtEntry } from '../core/art'
import { useApp } from './AppContext'
import { MonsterImage } from './MonsterImage'
import type { CatchReport } from './useTestRunner'
import './CatchScene.css'

/** 演出の時間（ms、演出が始まってから） */
const BALL_AT = 1000
const SHAKES_AT = [1100, 1700, 2300]
const RESULT_AT = 3000
/** 色ちがい: 「…あれ？」を見せてから結果を出すまで */
const SHINY_REVEAL_MS = 1800

type Phase = 'intro' | 'shake' | 'reveal' | 'done'

/** 結果の1行（結果画面の上にも出す）。色ちがいなら name は元のボスの名前 */
export function catchSummary(name: string, c: CatchReport): string {
  if (!c.success) return `${name}は にげていった…`
  const who = c.variant ? `いろちがいの ${name}` : name
  return c.first ? `${who}を つかまえた！` : `${who}が また なかまに なった！（${c.count}ひきめ）`
}

interface Props {
  enemy: ArtEntry
  result: CatchReport
  /** ほかの演出（クリア・レベルアップ・進化）のあとに始める（ms） */
  delay: number
  /** 結果が出たら呼ぶ */
  onDone?(): void
}

/** なかまに なりたそうに… → ボールがゆれる → （色ちがいなら「…あれ？」）→ つかまえた／にげていった */
export function CatchScene({ enemy, result, delay, onDone }: Props) {
  const { sound } = useApp()
  const [phase, setPhase] = useState<Phase>('intro')
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone
  const success = result.success
  const variant = success ? result.variant : null
  const shiny = variant !== null

  useEffect(() => {
    const finish = () => {
      setPhase('done')
      sound.playSe(success ? 'catchSuccess' : 'catchFail')
      onDoneRef.current?.()
    }
    const timers = [
      setTimeout(() => setPhase('shake'), delay + BALL_AT),
      ...SHAKES_AT.map((at) => setTimeout(() => sound.playSe('catchShake'), delay + at)),
      ...(shiny
        ? [
            setTimeout(() => {
              setPhase('reveal')
              sound.playSe('shiny')
            }, delay + RESULT_AT),
            setTimeout(finish, delay + RESULT_AT + SHINY_REVEAL_MS),
          ]
        : [setTimeout(finish, delay + RESULT_AT)]),
    ]
    return () => timers.forEach(clearTimeout)
  }, [delay, success, shiny, sound])

  const ballClass = phase === 'shake' ? 'catch-ball catch-ball--shake' : success ? 'catch-ball catch-ball--caught' : 'catch-ball catch-ball--open'
  const showVariant = variant && (phase === 'reveal' || phase === 'done')

  return (
    <section className={shiny && phase !== 'intro' && phase !== 'shake' ? 'catch catch--shiny' : 'catch'} style={{ animationDelay: `${delay}ms` }} aria-live="polite">
      <p className="catch__intro">{`${enemy.name}が なかまに なりたそうに こちらを みている…`}</p>
      <div className="catch__stage">
        {phase === 'intro' && <MonsterImage art={enemy} facing="right" className="catch__monster" />}
        {phase === 'done' && !success && <MonsterImage art={enemy} facing="right" className="catch__monster catch__monster--flee" />}
        {(phase === 'shake' || (phase === 'done' && !showVariant)) && <span className={ballClass} aria-hidden="true" />}
        {showVariant && <MonsterImage art={variant} facing="right" className="catch__monster catch__monster--shiny" />}
        {((phase === 'done' && success) || phase === 'reveal') && (
          <span className={shiny ? 'catch__sparkle catch__sparkle--shiny' : 'catch__sparkle'} aria-hidden="true" />
        )}
      </div>
      {phase === 'reveal' && <p className="catch__title catch__shiny-say">…あれ？ いろが ちがう！</p>}
      {phase === 'done' && (
        <div className="catch__result">
          <p className="catch__title">{catchSummary(enemy.name, result)}</p>
          {variant && <p className="catch__note">{variant.name}</p>}
          {success && result.first && <p className="catch__note">ずかんに とうろく！</p>}
          {success && !result.first && result.bonus > 0 && <p className="catch__note">{`ボーナス ＋${result.bonus} けいけんち`}</p>}
        </div>
      )}
    </section>
  )
}
