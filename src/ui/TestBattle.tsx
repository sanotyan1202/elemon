import { useEffect, useRef, useState } from 'react'
import { bossOf, creature, formArt, pickEnemy, type ArtEntry } from '../core/art'
import { formOf, levelOfExp } from '../core/growth'
import type { Grade } from '../core/types'
import { useApp } from './AppContext'
import { BattleArena } from './BattleArena'
import { useMonster } from './useMonster'

/** テスト1回ぶんの敵（boss ならその学年のボス）。最初に1度だけ選び、テスト中は変えない。 */
export function useTestEnemy(grade: Grade, boss = false): ArtEntry {
  const { art, rng } = useApp()
  const [enemy] = useState(() => {
    const c = boss ? bossOf(art, grade) : pickEnemy(art, grade, rng)
    return c ? formArt(c, 1) : art.fallbackEnemy
  })
  return enemy
}

/** correct / wrong のあと、攻撃の音まで少し間をあける */
const ATTACK_DELAY_MS = 200

interface Props {
  enemy: ArtEntry
  answers: readonly { correct: boolean }[]
  phase: 'asking' | 'feedback' | 'finished'
  /** 敵をたおすのに要る正解数 */
  hits: number
  /** ボス戦（敵を大きく出す） */
  boss?: boolean
}

/** テスト画面の上に出す戦いの場面。答えた直後（feedback）だけ動く。 */
export function TestBattle({ enemy, answers, phase, hits, boss = false }: Props) {
  const { art, sound } = useApp()
  const { profile } = useMonster()
  const last = answers[answers.length - 1]
  const answerSeq = phase === 'feedback' && last ? answers.length : 0
  const lastCorrect = last?.correct ?? false
  const playedSeq = useRef(0)
  useEffect(() => {
    // 答えるたびに1回だけ。正解 → correct のあと attack、不正解 → wrong のあと enemyAttack
    if (answerSeq === 0 || playedSeq.current === answerSeq) return
    playedSeq.current = answerSeq
    sound.playSe(lastCorrect ? 'correct' : 'wrong')
    setTimeout(() => sound.playSe(lastCorrect ? 'attack' : 'enemyAttack'), ATTACK_DELAY_MS)
  }, [answerSeq, lastCorrect, sound])
  if (!profile) return null
  const correct = answers.filter((a) => a.correct).length
  const event = phase === 'feedback' && last ? { kind: last.correct ? ('attack' as const) : ('hurt' as const), seq: answers.length } : null
  return (
    <BattleArena
      player={formArt(creature(art, profile.species)!, formOf('starter', profile.exp))}
      level={levelOfExp(profile.exp)}
      enemy={enemy}
      correct={correct}
      hits={hits}
      event={event}
      boss={boss}
    />
  )
}
