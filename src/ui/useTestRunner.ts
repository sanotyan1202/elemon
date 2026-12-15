import { useEffect, useReducer, useRef, useState } from 'react'
import { QUESTIONS_PER_TEST } from '../core/config'
import { bossBonus, CLEAR_BONUS } from '../core/growth'
import type { Rng } from '../core/random'
import { percentScoreOf, scoreOf, sessionReducer, startSession, type SessionQuestion, type SessionState } from '../core/testSession'
import { questionId, type Example, type Grade, type GradeData, type QuestionType } from '../core/types'
import { pickQuestions, type Candidate, type QuestionStat } from '../core/weakness'
import { useApp } from './AppContext'
import { useGradeData } from './useGradeData'

/** がくねんテスト（経験値なし）か、ステージのテストか、ボス */
export type TestMode = { kind: 'grade' } | { kind: 'stage'; stageId: string } | { kind: 'boss'; bossId: string }

export type Growth = { expBefore: number; expAfter: number }

/** ステージのテスト・ボスを終えたあとの結果 */
export interface StageReport extends Growth {
  kind: 'stage' | 'boss'
  id: string
  /** このテストで初めてクリアした */
  clearedNow: boolean
  /** まだ100点になっていないテスト（クリア済みなら null） */
  missing: QuestionType | null
}

export interface TestRunner {
  state: SessionState
  /** asking のときだけ有効。recordAnswer を1回だけ呼んで dispatch する。 */
  answer(given: string, correct: boolean): void
  next(): void
  /** テスト記録の保存に失敗したら true */
  saveFailed: boolean
  /** 点数（ステージのテスト・ボスは100点満点） */
  score: { score: number; max: number }
  /** ステージのテスト・ボスの結果。まだ（または失敗・がくねんテスト）なら null */
  stage: StageReport | null
}

export const questionType = (q: SessionQuestion, testType: QuestionType): QuestionType => q.type ?? testType

export function useTestRunner(grade: Grade, type: QuestionType, questions: SessionQuestion[], mode: TestMode = { kind: 'grade' }): TestRunner {
  const { store } = useApp()
  const [state, dispatch] = useReducer(sessionReducer, questions, startSession)
  const [saveFailed, setSaveFailed] = useState(false)
  const [stage, setStage] = useState<StageReport | null>(null)
  const answeredIndex = useRef(-1)
  const saved = useRef(false)
  const pending = useRef<Promise<unknown>[]>([])
  const modeRef = useRef(mode)
  modeRef.current = mode
  const score = mode.kind === 'grade' ? scoreOf(state) : percentScoreOf(state)

  useEffect(() => {
    if (state.phase !== 'finished' || saved.current) return
    saved.current = true
    const m = modeRef.current
    const { score, max } = m.kind === 'grade' ? scoreOf(state) : percentScoreOf(state)
    store
      .saveTestRecord({
        at: Date.now(),
        grade,
        type,
        score,
        max,
        items: state.answers.map((a) => ({ questionId: a.questionId, char: a.char, correct: a.correct })),
        kind: m.kind,
        ...(m.kind === 'stage' ? { stageId: m.stageId } : m.kind === 'boss' ? { stageId: m.bossId } : {}),
      })
      .catch((e) => {
        console.warn('failed to save test record', e)
        setSaveFailed(true)
      })
    if (m.kind === 'grade') return
    // 暫定: クリアした回だけ相棒に経験値を足す（Task 4 で正解ごとの経験値に置き換える）
    const addClearExp = async (clearedNow: boolean, amount: number): Promise<Growth> => {
      const companionId = (await store.getCompanion()) ?? (await store.getMonster())?.species
      if (!companionId) return { expBefore: 0, expAfter: 0 }
      if (!clearedNow) {
        const cur = await store.getCreature(companionId)
        return { expBefore: cur?.exp ?? 0, expAfter: cur?.exp ?? 0 }
      }
      return store.addExp(companionId, amount)
    }
    // すべての答えの書き込みを待ってから、ステージ・ボスの記録と経験値を更新する
    ;(async () => {
      await Promise.allSettled(pending.current)
      if (m.kind === 'boss') {
        const correct = state.answers.filter((a) => a.correct).length
        const outcome = await store.recordBoss(m.bossId, correct, state.questions.length, Date.now())
        const growth = await addClearExp(outcome.clearedNow, bossBonus(grade))
        setStage({ kind: 'boss', id: m.bossId, clearedNow: outcome.clearedNow, ...growth, missing: null })
        return
      }
      const outcome = await store.recordStageTest(m.stageId, type, score, Date.now())
      const growth = await addClearExp(outcome.clearedNow, CLEAR_BONUS[grade])
      // 先に結果を出す（あとの読み出しが失敗してもクリアは見せる）。missing はあとで足す
      setStage({ kind: 'stage', id: m.stageId, clearedNow: outcome.clearedNow, ...growth, missing: null })
      try {
        const p = (await store.getStageProgress([m.stageId])).get(m.stageId)
        const other: QuestionType = type === 'read' ? 'write' : 'read'
        const otherBest = (other === 'read' ? p?.bestRead : p?.bestWrite) ?? 0
        const missing = p?.clearedAt != null ? null : score < 100 ? type : otherBest < 100 ? other : null
        setStage((cur) => (cur ? { ...cur, missing } : cur))
      } catch (e) {
        console.warn('failed to read the stage progress', e)
      }
    })().catch((e) => console.warn('failed to record the stage test', e))
  }, [state, store, grade, type])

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

  return { state, answer, next, saveFailed, score, stage }
}

/** 候補から出題を選ぶ関数。既定は苦手度の重みつきで QUESTIONS_PER_TEST 問 */
export type PickFn = (cands: Candidate[], stats: Map<string, QuestionStat>, rng: Rng) => Candidate[]

const defaultPick: PickFn = (cands, stats, rng) => pickQuestions(cands, stats, QUESTIONS_PER_TEST, rng)

/**
 * 出題を作る。include が false の例文は pick の前に候補から外す。
 * build は選ばれた例文にだけ走り、null を返したらその問題は落とす（フォールバック）。
 * include / build / pick はインラインで渡されてよい（最新のものを ref で持ち、再出題はしない）。
 */
export function useTestQuestions(
  grade: Grade,
  type: QuestionType,
  build: (ex: Example, data: GradeData) => SessionQuestion | null,
  include?: (ex: Example, data: GradeData) => boolean,
  pick: PickFn = defaultPick,
): { questions: SessionQuestion[] | null; failed: boolean } {
  const { store, rng } = useApp()
  const { data, failed: loadFailed } = useGradeData(grade)
  const [result, setResult] = useState<{
    data: GradeData | null
    type: QuestionType
    questions: SessionQuestion[] | null
    failed: boolean
  }>({ data: null, type, questions: null, failed: false })
  const buildRef = useRef(build)
  buildRef.current = build
  const includeRef = useRef(include)
  includeRef.current = include
  const pickRef = useRef(pick)
  pickRef.current = pick

  useEffect(() => {
    if (!data) return
    let cancelled = false
    setResult({ data, type, questions: null, failed: false })
    ;(async () => {
      const examples = new Map<string, Example>()
      const cands = data.examples
        .filter((ex) => includeRef.current?.(ex, data) ?? true)
        .map((ex) => {
          const id = questionId(ex.id, type)
          examples.set(id, ex)
          return { id, char: ex.char }
        })
      const stats = await store.getStats(cands.map((c) => c.id))
      const picked = pickRef.current(cands, stats, rng)
      const qs = picked.flatMap((c) => {
        const q = buildRef.current(examples.get(c.id)!, data)
        return q ? [q] : []
      })
      if (!cancelled) setResult({ data, type, questions: qs, failed: false })
    })().catch(() => {
      if (!cancelled) setResult({ data, type, questions: null, failed: true })
    })
    return () => {
      cancelled = true
    }
  }, [grade, type, data, store, rng])

  // 学年・種類が変わった直後に古い結果を返さない
  const fresh = result.data === data && result.type === type
  return { questions: fresh ? result.questions : null, failed: loadFailed || (fresh && result.failed) }
}
