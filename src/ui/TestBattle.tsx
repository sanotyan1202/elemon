import { useEffect, useRef, useState } from 'react'
import { bossOf, formArt, pickEnemy, pickStageEnemy, type ArtEntry, type Creature } from '../core/art'
import { levelOfExp } from '../core/growth'
import { PLAYER_HP_PER_HIT, type Species } from '../core/monster'
import type { Phase } from '../core/testSession'
import type { Grade } from '../core/types'
import { useApp } from './AppContext'
import { BattleArena } from './BattleArena'
import { companionArt, companionFacing, type Companion } from './screens/CompanionSelect'

export interface TestEnemy {
  /** 対応表にいない（代わりの絵）ときは null。捕まえられない */
  creature: Creature | null
  art: ArtEntry
  /** その子（最初の3匹）を えらんだ人だけが 会える レアモンスター */
  rare: boolean
}

/**
 * テスト1回ぶんの敵（boss ならその学年のボス）。最初に1度だけ選び、テスト中は変えない。
 * ステージなら、starter（最初に えらんだ子）の レアモンスターが RARE_CHANCE で かわりに 出る。ボスは かわらない。
 */
export function useTestEnemy(grade: Grade, boss = false, starter: Species | null = null): TestEnemy {
  const { art, rng } = useApp()
  const [enemy] = useState<TestEnemy>(() => {
    const { creature: c, rare } = boss
      ? { creature: bossOf(art, grade), rare: false }
      : starter
        ? pickStageEnemy(art, grade, starter, rng)
        : { creature: pickEnemy(art, grade, rng), rare: false }
    return c ? { creature: c, art: formArt(c, 1), rare } : { creature: null, art: art.fallbackEnemy, rare: false }
  })
  return enemy
}

/** レアモンスター あらわる！ を 見せる 時間（ms）。この あいだ だけ もんだいに さわれない */
export const RARE_INTRO_MS = 1500
export const RARE_INTRO_REDUCED_MS = 900

/** correct / wrong のあと、攻撃の音まで少し間をあける */
const ATTACK_DELAY_MS = 200

interface Props {
  companion: Companion
  enemy: ArtEntry
  answers: readonly { correct: boolean }[]
  phase: Phase
  /** 敵をたおすのに要る正解数 */
  hits: number
  /** 敵のレベル */
  enemyLevel: number
  /** こちらが 耐えられる まちがいの数 */
  toFaint: number
  /** ボス戦（敵を大きく出す） */
  boss?: boolean
  /** その学年の 戦いの 背景（art/…） */
  background?: string | null
  /** レアモンスター（敵が きらきら ひかる） */
  rare?: boolean
  /** レアモンスター あらわる！ を 見せている あいだ */
  rareIntro?: boolean
}

/** テスト画面の上に出す戦いの場面。答えた直後（feedback。やられた ときは finished）だけ動く。 */
export function TestBattle({
  companion,
  enemy,
  answers,
  phase,
  hits,
  enemyLevel,
  toFaint,
  boss = false,
  background = null,
  rare = false,
  rareIntro = false,
}: Props) {
  const { sound } = useApp()
  const last = answers[answers.length - 1]
  const answered = phase !== 'asking'
  const answerSeq = answered && last ? answers.length : 0
  const lastCorrect = last?.correct ?? false
  const playedSeq = useRef(0)
  useEffect(() => {
    // 答えるたびに1回だけ。正解 → correct のあと attack、不正解 → wrong のあと enemyAttack
    if (answerSeq === 0 || playedSeq.current === answerSeq) return
    playedSeq.current = answerSeq
    sound.playSe(lastCorrect ? 'correct' : 'wrong')
    setTimeout(() => sound.playSe(lastCorrect ? 'attack' : 'enemyAttack'), ATTACK_DELAY_MS)
  }, [answerSeq, lastCorrect, sound])
  const correct = answers.filter((a) => a.correct).length
  const wrong = answers.length - correct
  const event = answered && last ? { kind: last.correct ? ('attack' as const) : ('hurt' as const), seq: answers.length } : null
  const maxHp = PLAYER_HP_PER_HIT * toFaint
  return (
    <BattleArena
      player={companionArt(companion)}
      playerFacing={companionFacing(companion.creature, companionArt(companion))}
      level={levelOfExp(companion.exp)}
      playerHp={Math.max(0, maxHp - PLAYER_HP_PER_HIT * wrong)}
      playerMaxHp={maxHp}
      damage={PLAYER_HP_PER_HIT}
      enemy={enemy}
      enemyLevel={enemyLevel}
      correct={correct}
      hits={hits}
      event={event}
      boss={boss}
      background={background}
      rare={rare}
      rareIntro={rareIntro}
    />
  )
}
