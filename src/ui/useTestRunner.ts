import { useEffect, useReducer, useRef, useState } from 'react'
import { QUESTIONS_PER_TEST } from '../core/config'
import { learnedChars } from '../core/monster'
import { scoreOf, sessionReducer, startSession, type SessionQuestion, type SessionState } from '../core/testSession'
import { questionId, type Example, type Grade, type GradeData, type QuestionType } from '../core/types'
import { pickQuestions } from '../core/weakness'
import { useApp } from './AppContext'
import { useGradeData } from './useGradeData'

export interface TestRunner {
  state: SessionState
  /** asking のときだけ有効。recordAnswer を1回だけ呼んで dispatch する。 */
  answer(given: string, correct: boolean): void
  next(): void
  /** テスト記録の保存に失敗したら true */
  saveFailed: boolean
  /** 覚えた数の最大値の変化。まだ（または失敗）なら null */
  growth: Growth | null
}

export type Growth = { before: number; after: number }

export function useTestRunner(grade: Grade, type: QuestionType, questions: SessionQuestion[]): TestRunner {
  const { store } = useApp()
  const [state, dispatch] = useReducer(sessionReducer, questions, startSession)
  const [saveFailed, setSaveFailed] = useState(false)
  const answeredIndex = useRef(-1)
  const saved = useRef(false)
  const pending = useRef<Promise<unknown>[]>([])
  const [growth, setGrowth] = useState<Growth | null>(null)

  useEffect(() => {
    if (state.phase !== 'finished' || saved.current) return
    saved.current = true
    const { score, max } = scoreOf(state)
    store
      .saveTestRecord({
        at: Date.now(),
        grade,
        type,
        score,
        max,
        items: state.answers.map((a) => ({ questionId: a.questionId, char: a.char, correct: a.correct })),
      })
      .catch((e) => {
        console.warn('failed to save test record', e)
        setSaveFailed(true)
      })
    // すべての答えの書き込みを待ってから、覚えた数の最大値を上げる
    ;(async () => {
      await Promise.allSettled(pending.current)
      const learned = learnedChars(await store.allStats())
      setGrowth(await store.raiseMaxLearned(learned.size))
    })().catch((e) => console.warn('failed to update monster growth', e))
  }, [state, store, grade, type])

  const answer = (given: string, correct: boolean) => {
    if (state.phase !== 'asking' || answeredIndex.current === state.index) return
    answeredIndex.current = state.index
    const q = state.questions[state.index]
    pending.current.push(
      store
        .recordAnswer(q.questionId, q.example.char, type, correct, Date.now())
        .catch((e) => console.warn('failed to record answer', e)),
    )
    dispatch({ type: 'answer', given, correct })
  }

  const next = () => dispatch({ type: 'next' })

  return { state, answer, next, saveFailed, growth }
}

/**
 * 出題を作る。include が false の例文は pickQuestions の前に候補から外す。
 * build は選ばれた例文にだけ走り、null を返したらその問題は落とす（フォールバック）。
 * include / build はインラインで渡されてよい（最新のものを ref で持ち、再出題はしない）。
 */
export function useTestQuestions(
  grade: Grade,
  type: QuestionType,
  build: (ex: Example, data: GradeData) => SessionQuestion | null,
  include?: (ex: Example, data: GradeData) => boolean,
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
      const picked = pickQuestions(cands, stats, QUESTIONS_PER_TEST, rng)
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
