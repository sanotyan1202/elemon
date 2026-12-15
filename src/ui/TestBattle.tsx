import { useEffect, useRef, useState } from 'react'
import { monsterArt, pickEnemy, type ArtEntry } from '../core/art'
import { levelOf } from '../core/monster'
import type { Grade } from '../core/types'
import { useApp } from './AppContext'
import { BattleArena } from './BattleArena'
import { useMonster } from './useMonster'

/** テスト1回ぶんの敵。最初に1度だけ選び、テスト中は変えない。 */
export function useTestEnemy(grade: Grade): ArtEntry {
  const { art, rng } = useApp()
  const [enemy] = useState(() => pickEnemy(art, grade, rng))
  return enemy
}

/** correct / wrong のあと、攻撃の音まで少し間をあける */
const ATTACK_DELAY_MS = 200

interface Props {
  enemy: ArtEntry
  answers: readonly { correct: boolean }[]
  phase: 'asking' | 'feedback' | 'finished'
}

/** テスト画面の上に出す戦いの場面。答えた直後（feedback）だけ動く。 */
export function TestBattle({ enemy, answers, phase }: Props) {
  const { art } = useApp()
  const { profile } = useMonster()
  const { sound } = useApp()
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
      player={monsterArt(art, profile.species, profile.maxLearned)}
      level={levelOf(profile.maxLearned)}
      enemy={enemy}
      correct={correct}
      event={event}
    />
  )
}
