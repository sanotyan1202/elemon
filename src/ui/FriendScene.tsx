import { useEffect, useRef, useState } from 'react'
import type { ArtEntry } from '../core/art'
import { useApp } from './AppContext'
import { useKanjiText } from './KanjiText'
import { MonsterImage } from './MonsterImage'
import type { CatchReport } from './useTestRunner'
import './FriendScene.css'

/** 演出の時間（ms、演出が始まってから） */
const HEARTS_AT = [900, 1500, 2100]
const RESULT_AT = 2800
/** 色ちがい: 「…あれ？」を見せてから結果を出すまで */
const SHINY_REVEAL_MS = 1800

type Phase = 'wait' | 'intro' | 'reveal' | 'done'

/** なかまに なったときの1行（結果画面の上の場面の下にも出す）。色ちがいなら name は元のボスの名前 */
export function friendSummary(name: string, c: CatchReport, rare = false): string {
  const who = rare ? `レアモンスターの ${name}` : c.variant ? `いろちがいの ${name}` : name
  return c.first ? `${who}が {仲間|なかま}に なった！` : `${who}が また {仲間|なかま}に なった！（${c.count}ひきめ）`
}

interface Props {
  enemy: ArtEntry
  /** なかまに なった結果（success のときだけ 使う） */
  result: CatchReport
  /** ほかの音（クリア・レベルアップ・進化）と かさならないように まつ（ms） */
  delay: number
  /** レアモンスター（「レアモンスターの ○○が なかまに なった！」） */
  rare?: boolean
  /** 場面が始まったら呼ぶ（たおした！ と 元の敵を かくす） */
  onStart?(): void
  /** 結果が出たら呼ぶ */
  onDone?(): void
}

const HEARTS = [0, 1, 2, 3, 4]

/**
 * 結果画面の上の場面（.ending の中）に重ねる。たおした敵が おきあがって、こちらを見て、
 * ハートが ふわっと出て、おじぎして、なかまの となりへ ぴょん。色ちがいなら「…あれ？」のあとに いろが かわる。
 */
export function FriendScene({ enemy, result, delay, rare = false, onStart, onDone }: Props) {
  const { sound } = useApp()
  const t = useKanjiText()
  const [phase, setPhase] = useState<Phase>('wait')
  const cb = useRef({ onStart, onDone })
  cb.current = { onStart, onDone }
  const variant = result.variant
  const shiny = variant !== null

  useEffect(() => {
    const finish = () => {
      setPhase('done')
      sound.playSe('friend')
      cb.current.onDone?.()
    }
    const timers = [
      setTimeout(() => {
        setPhase('intro')
        cb.current.onStart?.()
      }, delay),
      ...HEARTS_AT.map((at) => setTimeout(() => sound.playSe('heart'), delay + at)),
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
  }, [delay, shiny, sound])

  if (phase === 'wait') return null
  const art = variant && phase !== 'intro' ? variant : enemy
  // はじめ（ハートが 出る あいだ）は 文を 出さない
  const text =
    phase === 'intro' ? null : t(phase === 'reveal' ? '…あれ？ {色|いろ}が ちがう！' : friendSummary(enemy.name, result, rare))

  return (
    <div className={`friend friend--${phase}${shiny && phase !== 'intro' ? ' friend--shiny' : ''}`} aria-live="polite">
      {phase === 'done' ? (
        <p className="friend__text catch-summary" role="status">{text}</p>
      ) : (
        text && <p className="friend__text">{text}</p>
      )}
      <span className="friend__enemy">
        <MonsterImage art={art} facing="right" className={variant && art === variant ? 'friend__shiny-art' : undefined} />
      </span>
      {phase === 'intro' && (
        <span className="friend__hearts" aria-hidden="true">
          {HEARTS.map((i) => (
            <span key={i} className="friend__heart" style={{ animationDelay: `${0.9 + i * 0.35}s`, left: `${30 + ((i * 17) % 40)}%` }}>
              {i % 2 === 0 ? '💗' : '✨'}
            </span>
          ))}
        </span>
      )}
      {phase !== 'intro' && <span className={shiny ? 'friend__glow friend__glow--shiny' : 'friend__glow'} aria-hidden="true" />}
    </div>
  )
}
