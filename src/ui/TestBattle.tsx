import { useEffect, useRef, useState } from 'react'
import { bossOf, formArt, pickEnemy, pickStageEnemy, type ArtEntry, type Creature } from '../core/art'
import { levelOfExp } from '../core/growth'
import { healSize, HIT_UNITS, hitSize, shownHp, type Species } from '../core/monster'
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
export function useTestEnemy(grade: Grade, boss = false, starter: Species | null = null, pool: Creature[] = []): TestEnemy {
  const { art, rng } = useApp()
  const [enemy] = useState<TestEnemy>(() => {
    const { creature: c, rare } = boss
      ? { creature: bossOf(art, grade), rare: false }
      : starter
        ? pickStageEnemy(art, grade, starter, rng, pool)
        : pool.length > 0
          ? { creature: pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))], rare: false }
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
  /** こちらの たいりょく（見せる さいだいHP）。なければ 10 × toFaint */
  playerMaxHp?: number
  /** 敵の たいりょく（見せる さいだいHP）。なければ 数字は 出さない */
  enemyMaxHp?: number
  /** うけた ダメージ（半分の こうげきの 単位、SessionState.damage）。なければ まちがえた数から */
  damage?: number
  /** なぞり練習で 回復した 回数（ふえたら 回復の 演出） */
  heals?: number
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
  playerMaxHp,
  enemyMaxHp,
  damage,
  heals = 0,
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
  // さいだいHP（こちらの たいりょく）。なければ 1回 10 として 倒れる回数ぶん
  const maxHp = playerMaxHp ?? 10 * toFaint
  // うけた こうげきの 回数（回復で 0.5 ずつ へる）
  const taken = damage !== undefined ? damage / HIT_UNITS : wrong
  const hit = hitSize(maxHp, toFaint)
  return (
    <BattleArena
      player={companionArt(companion)}
      playerFacing={companionFacing(companion.creature, companionArt(companion))}
      level={levelOfExp(companion.exp)}
      playerHp={shownHp(maxHp, taken, toFaint)}
      playerMaxHp={maxHp}
      damage={hit}
      healSeq={heals}
      heal={healSize(maxHp, toFaint)}
      enemy={enemy}
      enemyLevel={enemyLevel}
      enemyMaxHp={enemyMaxHp}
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
