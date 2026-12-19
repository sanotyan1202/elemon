import { useEffect, useReducer, useRef, useState } from 'react'
import { creature, formArt, type ArtEntry } from '../core/art'
import {
  bossBonus,
  catchChance,
  CLEAR_BONUS,
  correctExp,
  duplicateBonus,
  battleExp,
  EXP_PER_CORRECT,
  expOfLevel,
  rollCatch,
  rollShiny,
} from '../core/growth'
import { battleOutcome } from '../core/monster'
import { sessionReducer, startSession, type SessionQuestion, type SessionState } from '../core/testSession'
import type { Grade, QuestionType } from '../core/types'
import { DEFEATED_SCORE, type StageProgress } from '../storage/db'
import { useApp } from './AppContext'

/** ステージのテストか、ボス */
export type TestMode = { kind: 'stage'; stageId: string } | { kind: 'boss'; bossId: string }

export type Growth = { expBefore: number; expAfter: number }

/** 戦いの相手と味方 */
export interface BattleSetup {
  /** 連れていった子の id（経験値が入る） */
  companionId: string
  /** 敵の id。対応表にいない（代わりの絵）なら null で、捕まえられない */
  enemyId: string | null
  /** 敵をたおすのに要る正解数 */
  hits: number
  /** こちらが 耐えられる まちがいの数（battleNumbers の toFaint）。この回数 まちがえると やられて おわる */
  toFaint: number
  /** 連れていった子の レベル（バトルの はじめ）。敵との 差で 経験値が かわる。なければ 敵と 同じ あつかい */
  companionLevel?: number
  /** 敵の レベル */
  enemyLevel?: number
}

/** 倒したあとの抽選の結果 */
export interface CatchReport {
  success: boolean
  /** はじめて捕まえた（図鑑に とうろく） */
  first: boolean
  /** 捕まえた数（この回を入れて） */
  count: number
  /** 2回目以降のボーナスの経験値（捕まえた子に入る） */
  bonus: number
  /** 色ちがいを捕まえたら、その子の絵（結果画面で はじめて見せる）。ふつうなら null */
  variant: ArtEntry | null
}

/** テストを終えたあとの結果（答えの書き込みがすべて終わってから1回だけ作る） */
export interface TestReport {
  kind: TestMode['kind']
  /** ステージ・ボスをこのテストで初めてクリアした */
  clearedNow: boolean
  /** 連れていった子の経験値（入れられなかったら null） */
  growth: Growth | null
  /** 倒して抽選したときだけ（逃げられた・捕まえられない敵・記録の失敗なら null） */
  catch: CatchReport | null
}

export interface TestRunner {
  state: SessionState
  /** asking のときだけ有効。recordAnswer を1回だけ呼んで dispatch する。 */
  answer(given: string, correct: boolean): void
  next(): void
  /** その問題の feedback のときだけ すすむ（自動の つぎへ 用） */
  nextFrom(index: number): void
  /** テスト記録の保存に失敗したら true */
  saveFailed: boolean
  /** なぞり練習の けっか（clean なら 回復） */
  practiced(clean: boolean): void
  /** せいかいの数 / 問題の数 */
  tally: { correct: number; total: number }
  /** 経験値・クリア・捕まえた結果。まだなら null */
  report: TestReport | null
}

export const questionType = (q: SessionQuestion, testType: QuestionType): QuestionType => q.type ?? testType

export function useTestRunner(
  grade: Grade,
  type: QuestionType,
  questions: SessionQuestion[],
  mode: TestMode,
  battle: BattleSetup,
): TestRunner {
  const { store, rng, art } = useApp()
  const artRef = useRef(art)
  artRef.current = art
  // 敵を たおすか やられるまで つづく（ボスも）。書く問題で まちがえたら なぞり練習（ステージも ボスも）
  const [state, dispatch] = useReducer(sessionReducer, questions, (qs) =>
    startSession(qs, battle.toFaint, {
      hitsToWin: battle.hits,
      practiceOnMiss: true,
    }),
  )
  const [saveFailed, setSaveFailed] = useState(false)
  const [report, setReport] = useState<TestReport | null>(null)
  const answeredIndex = useRef(-1)
  // StrictMode で effect が2回走っても、記録・経験値・捕獲は1回だけ
  const saved = useRef(false)
  const pending = useRef<Promise<unknown>[]>([])
  const modeRef = useRef(mode)
  modeRef.current = mode
  const battleRef = useRef(battle)
  battleRef.current = battle
  const tally = tallyOf(state)

  useEffect(() => {
    if (state.phase !== 'finished' || saved.current) return
    saved.current = true
    const m = modeRef.current
    const b = battleRef.current
    // きろくの 点数: 正解の数 / 答えた数（表示は 答えの ならびから 数える）
    const { correct: score, total: max } = tallyOf(state)
    store
      .saveTestRecord({
        at: Date.now(),
        grade,
        type,
        score,
        max,
        items: state.answers.map((a) => ({ questionId: a.questionId, char: a.char, correct: a.correct })),
        kind: m.kind,
        stageId: m.kind === 'stage' ? m.stageId : m.bossId,
      })
      .catch((e) => {
        console.warn('failed to save test record', e)
        setSaveFailed(true)
      })
    const correct = state.answers.filter((a) => a.correct).length
    const misses = state.answers.length - correct
    // たおした: やられずに 要る正解数に とどいた（ボスも 同じ）
    const defeated = !state.knockedOut && battleOutcome(correct, b.hits) === 'win'
    // すべての答えの書き込みを待ってから、ステージ・ボスの記録 → 経験値 → 捕まえる抽選
    ;(async () => {
      await Promise.allSettled(pending.current)
      const progressId = m.kind === 'boss' ? m.bossId : m.stageId
      // 2回目以降かどうかは、この回を記録する前の記録で決める（はじめて たおした回そのものは満額）
      let before: StageProgress | undefined
      try {
        before = (await store.getStageProgress([progressId])).get(progressId)
      } catch (e) {
        console.warn('failed to read the stage progress', e)
      }
      // クリアずみの ステージ・ボスを もう一度 やると 50%
      const repeat = before?.clearedAt != null

      let clearedNow = false
      try {
        const outcome =
          m.kind === 'boss'
            ? await store.recordBoss(m.bossId, correct, b.hits, Date.now())
            : await store.recordStageBattle(m.stageId, defeated ? DEFEATED_SCORE : 0, Date.now())
        clearedNow = outcome.clearedNow
      } catch (e) {
        console.warn('failed to record the stage test', e)
      }

      // 正解の分は逃げられても入る。初クリアならボーナスも。2回目以降は 50%。
      // ステージは 問題ごと（書く問題は 1.2 倍）。ボスは 今までどおり 1問 同じ
      // 連れていった子と 敵の レベルの差で 倍率（敵が つよいほど ふえ、よわいほど へる）
      const bonus = !clearedNow ? 0 : m.kind === 'boss' ? bossBonus(grade) : CLEAR_BONUS[grade]
      const correctTypes = state.answers.flatMap((a, i) => (a.correct ? [questionType(state.questions[i], type)] : []))
      const earned = m.kind === 'boss' ? correct * EXP_PER_CORRECT[grade] : correctExp(grade, correctTypes)
      const enemyLv = b.enemyLevel ?? b.companionLevel ?? 1
      const amount = battleExp(earned + bonus, { repeat, myLevel: b.companionLevel ?? enemyLv, enemyLevel: enemyLv })
      let growth: Growth | null = null
      try {
        growth = await store.addExp(b.companionId, amount)
      } catch (e) {
        console.warn('failed to add exp', e)
      }

      // 倒したときだけ抽選する（やられたときは しない）
      let caught: CatchReport | null = null
      if (b.enemyId && defeated) {
        if (!rollCatch(catchChance(m.kind, { defeated, misses }), rng)) {
          caught = { success: false, first: false, count: 0, bonus: 0, variant: null }
        } else {
          // ボスは さらに 色ちがいの抽選。当たったら色ちがいの子を捕まえる（戦いの間はふつうの色）
          const shiny = m.kind === 'boss' ? rollShiny(rng) : null
          const v = shiny ? creature(artRef.current, `${b.enemyId}-${shiny}`) : null
          const caughtId = v ? v.id : b.enemyId
          try {
            // 敵として 出た レベルの まま なかまに なる
            const r = await store.catchCreature(caughtId, duplicateBonus(grade), Date.now(), expOfLevel(enemyLv))
            const bonusGained = r.expAfter - r.expBefore
            caught = { success: true, first: r.first, count: r.count, bonus: bonusGained, variant: v ? formArt(v, 1) : null }
            // 連れていった子と同じ子を捕まえたら、ボーナスも成長に入れる（レベル・進化・バーに反映）
            if (caughtId === b.companionId && growth && bonusGained > 0) {
              growth = { ...growth, expAfter: growth.expAfter + bonusGained }
            }
          } catch (e) {
            console.warn('failed to record the catch', e)
          }
        }
      }

      setReport({ kind: m.kind, clearedNow, growth, catch: caught })
    })().catch((e) => console.warn('failed to finish the test', e))
  }, [state, store, grade, type, rng])

  const answer = (given: string, correct: boolean) => {
    if (state.phase !== 'asking' || answeredIndex.current === state.index) return
    answeredIndex.current = state.index
    const q = state.questions[state.index]
    pending.current.push(
      store
        .recordAnswer(q.questionId, q.example.char, questionType(q, type), correct, Date.now())
        .catch((e) => console.warn('failed to record answer', e)),
    )
    dispatch({ type: 'answer', given, correct })
  }

  const next = () => dispatch({ type: 'next' })
  const nextFrom = (index: number) => dispatch({ type: 'next', index })

  const practiced = (clean: boolean) => dispatch({ type: 'practiced', clean })

  return { state, answer, next, nextFrom, practiced, saveFailed, tally, report }
}

/** 結果の「せいかい ○もん / ○もん」: 正解の数 / 答えた数（敵を たおすまで つづくので） */
export function tallyOf(s: SessionState): { correct: number; total: number } {
  return { correct: s.answers.filter((a) => a.correct).length, total: s.answers.length }
}
