import { useState } from 'react'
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

interface Props {
  enemy: ArtEntry
  answers: readonly { correct: boolean }[]
  phase: 'asking' | 'feedback' | 'finished'
}

/** テスト画面の上に出す戦いの場面。答えた直後（feedback）だけ動く。 */
export function TestBattle({ enemy, answers, phase }: Props) {
  const { art } = useApp()
  const { profile } = useMonster()
  if (!profile) return null
  const correct = answers.filter((a) => a.correct).length
  const last = answers[answers.length - 1]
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
