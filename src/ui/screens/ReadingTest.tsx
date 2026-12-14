import { useEffect, useReducer, useRef, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { makeReadingChoices } from '../../core/choices'
import { QUESTIONS_PER_TEST } from '../../core/config'
import { toDisplayParts } from '../../core/sentence'
import { scoreOf, sessionReducer, startSession, type SessionQuestion } from '../../core/testSession'
import { questionId, type Grade } from '../../core/types'
import { pickQuestions } from '../../core/weakness'
import { SentenceView } from '../SentenceView'
import { useApp } from '../AppContext'
import { parseGrade } from '../grade'
import TestResult from './TestResult'

export default function ReadingTest() {
  const grade = parseGrade(useParams().grade)
  if (!grade) return <Navigate to="/test" replace />
  return <Loader grade={grade} />
}

function Loader({ grade }: { grade: Grade }) {
  const { store, loadGrade, rng } = useApp()
  const [questions, setQuestions] = useState<SessionQuestion[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    setQuestions(null)
    setFailed(false)
    ;(async () => {
      const data = await loadGrade(grade)
      const cands = data.examples.map((ex) => ({ id: questionId(ex.id, 'read'), char: ex.char }))
      const stats = await store.getStats(cands.map((c) => c.id))
      const picked = pickQuestions(cands, stats, QUESTIONS_PER_TEST, rng)
      const byId = new Map(data.examples.map((ex) => [questionId(ex.id, 'read'), ex]))
      const qs = picked.map((c): SessionQuestion => {
        const example = byId.get(c.id)!
        return { questionId: c.id, example, choices: makeReadingChoices(example, data.kanji, rng) }
      })
      if (!cancelled) setQuestions(qs)
    })().catch(() => {
      if (!cancelled) setFailed(true)
    })
    return () => {
      cancelled = true
    }
  }, [grade, store, loadGrade, rng])

  if (failed) {
    return (
      <main className="screen">
        <Link className="back" to="/">ホームへ</Link>
        <p className="notice">もんだいを よみこめなかったよ</p>
      </main>
    )
  }
  if (!questions) return <main className="screen"><p>よみこみちゅう…</p></main>
  if (questions.length === 0) {
    return (
      <main className="screen">
        <Link className="back" to="/">ホームへ</Link>
        <p className="notice">もんだいが まだ ないよ</p>
      </main>
    )
  }
  return <Session grade={grade} questions={questions} />
}

function Session({ grade, questions }: { grade: Grade; questions: SessionQuestion[] }) {
  const { store, gradeMap } = useApp()
  const [state, dispatch] = useReducer(sessionReducer, questions, startSession)
  const answeredIndex = useRef(-1)
  const saved = useRef(false)

  useEffect(() => {
    if (state.phase !== 'finished' || saved.current) return
    saved.current = true
    const { score, max } = scoreOf(state)
    store.saveTestRecord({
      at: Date.now(),
      grade,
      type: 'read',
      score,
      max,
      items: state.answers.map((a) => ({ questionId: a.questionId, char: a.char, correct: a.correct })),
    }).catch((e) => console.warn('failed to save test record', e))
  }, [state, store, grade])

  if (state.phase === 'finished') return <TestResult state={state} />

  const q = state.questions[state.index]
  const correctReading = q.example.targetReading
  const last = state.answers[state.answers.length - 1]
  const given = state.phase === 'feedback' ? last.given : null

  const choose = (choice: string) => {
    if (state.phase !== 'asking' || answeredIndex.current === state.index) return
    answeredIndex.current = state.index
    const correct = choice === correctReading
    store
      .recordAnswer(q.questionId, q.example.char, 'read', correct, Date.now())
      .catch((e) => console.warn('failed to record answer', e))
    dispatch({ type: 'answer', given: choice, correct })
  }

  return (
    <main className="screen">
      <Link className="back" to="/">ホームへ</Link>
      <p className="progress">{state.index + 1} / {state.questions.length} もんめ</p>
      <SentenceView parts={toDisplayParts(q.example, 'read', grade, gradeMap)} />
      <p>この かんじの よみは？</p>
      <div className="choices">
        {q.choices.map((c) => {
          let cls = 'btn choice'
          if (given !== null) {
            if (c === correctReading) cls += ' correct'
            else if (c === given) cls += ' wrong'
          }
          return (
            <button key={c} type="button" className={cls} disabled={state.phase !== 'asking'} onClick={() => choose(c)}>
              {c}
            </button>
          )
        })}
      </div>
      {state.phase === 'feedback' && (
        <div className="feedback" role="status">
          {last.correct ? (
            <p className="ok">〇 せいかい！</p>
          ) : (
            <p className="ng">✕ ざんねん</p>
          )}
          <p>せいかいは「{correctReading}」</p>
          <button type="button" className="btn primary" onClick={() => dispatch({ type: 'next' })}>
            つぎへ
          </button>
        </div>
      )}
    </main>
  )
}