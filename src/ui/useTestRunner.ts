import { useEffect, useReducer, useRef, useState } from 'react'
import { QUESTIONS_PER_TEST } from '../core/config'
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
}

export function useTestRunner(grade: Grade, type: QuestionType, questions: SessionQuestion[]): TestRunner {
  const { store } = useApp()
  const [state, dispatch] = useReducer(sessionReducer, questions, startSession)
  const [saveFailed, setSaveFailed] = useState(false)
  const answeredIndex = useRef(-1)
  const saved = useRef(false)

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
  }, [state, store, grade, type])

  const answer = (given: string, correct: boolean) => {
    if (state.phase !== 'asking' || answeredIndex.current === state.index) return
    answeredIndex.current = state.index
    const q = state.questions[state.index]
    store
      .recordAnswer(q.questionId, q.example.char, type, correct, Date.now())
      .catch((e) => console.warn('failed to record answer', e))
    dispatch({ type: 'answer', given, correct })
  }

  const next = () => dispatch({ type: 'next' })

  return { state, answer, next, saveFailed }
}

/**
 * 出題を作る。build が null を返した例文は候補から外す（pickQuestions の前に除外するので枠を取らない）。
 * build はインラインで渡されてよい（最新のものを ref で持ち、再出題はしない）。
 */
export function useTestQuestions(
  grade: Grade,
  type: QuestionType,
  build: (ex: Example, data: GradeData) => SessionQuestion | null,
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

  useEffect(() => {
    if (!data) return
    let cancelled = false
    setResult({ data, type, questions: null, failed: false })
    ;(async () => {
      const built = new Map<string, SessionQuestion>()
      for (const ex of data.examples) {
        const q = buildRef.current(ex, data)
        if (q) built.set(questionId(ex.id, type), q)
      }
      const cands = data.examples
        .filter((ex) => built.has(questionId(ex.id, type)))
        .map((ex) => ({ id: questionId(ex.id, type), char: ex.char }))
      const stats = await store.getStats(cands.map((c) => c.id))
      const picked = pickQuestions(cands, stats, QUESTIONS_PER_TEST, rng)
      const qs = picked.map((c) => built.get(c.id)!)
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
