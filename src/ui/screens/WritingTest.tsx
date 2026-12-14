import { useEffect, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { judge, type JudgeResult } from '../../core/handwriting/judge'
import { toDisplayParts } from '../../core/sentence'
import type { Point, StrokeSet } from '../../core/strokes'
import type { SessionQuestion } from '../../core/testSession'
import { questionId, type Grade } from '../../core/types'
import { HandwritingPad } from '../HandwritingPad'
import { KanjiOverlay } from '../KanjiOverlay'
import { SentenceView } from '../SentenceView'
import { useApp } from '../AppContext'
import { parseGrade } from '../grade'
import { useTestQuestions, useTestRunner } from '../useTestRunner'
import TestResult from './TestResult'

export default function WritingTest() {
  const grade = parseGrade(useParams().grade)
  if (!grade) return <Navigate to="/test" replace />
  return <StrokeLoader grade={grade} />
}

function Notice({ children }: { children: string }) {
  return (
    <main className="screen">
      <Link className="back" to="/">ホームへ</Link>
      <p className="notice">{children}</p>
    </main>
  )
}

function StrokeLoader({ grade }: { grade: Grade }) {
  const { loadStrokes } = useApp()
  const [res, setRes] = useState<{ grade: Grade; strokes: StrokeSet | null; failed: boolean } | null>(null)

  useEffect(() => {
    let cancelled = false
    loadStrokes(grade).then(
      (strokes) => {
        if (!cancelled) setRes({ grade, strokes, failed: false })
      },
      () => {
        if (!cancelled) setRes({ grade, strokes: null, failed: true })
      },
    )
    return () => {
      cancelled = true
    }
  }, [grade, loadStrokes])

  if (!res || res.grade !== grade) return <main className="screen"><p>よみこみちゅう…</p></main>
  if (res.failed || !res.strokes) return <Notice>もんだいを よみこめなかったよ</Notice>
  return <Loader grade={grade} strokes={res.strokes} />
}

function Loader({ grade, strokes }: { grade: Grade; strokes: StrokeSet }) {
  const { questions, failed } = useTestQuestions(
    grade,
    'write',
    (example) => ({ questionId: questionId(example.id, 'write'), example, choices: [] }),
    (example) => example.char in strokes,
  )

  if (failed) return <Notice>もんだいを よみこめなかったよ</Notice>
  if (!questions) return <main className="screen"><p>よみこみちゅう…</p></main>
  if (questions.length === 0) return <Notice>もんだいが まだ ないよ</Notice>
  return <Session grade={grade} questions={questions} strokes={strokes} />
}

function Session({ grade, questions, strokes }: { grade: Grade; questions: SessionQuestion[]; strokes: StrokeSet }) {
  const { gradeMap } = useApp()
  const { state, answer, next, saveFailed } = useTestRunner(grade, 'write', questions)
  const [attempt, setAttempt] = useState<{ index: number; drawn: Point[][]; result: JudgeResult } | null>(null)

  if (state.phase === 'finished') return <TestResult state={state} saveFailed={saveFailed} />

  const q = state.questions[state.index]
  const model = strokes[q.example.char]
  const feedback = state.phase === 'feedback' && attempt?.index === state.index ? attempt : null

  const submit = (drawn: Point[][]) => {
    if (state.phase !== 'asking') return
    const result = judge(drawn, model.pts)
    setAttempt({ index: state.index, drawn, result })
    answer('', result.ok)
  }

  return (
    <main className="screen">
      <Link className="back" to="/">ホームへ</Link>
      <p className="progress">{state.index + 1} / {state.questions.length} もんめ</p>
      <SentenceView parts={toDisplayParts(q.example, 'write', grade, gradeMap)} />
      <p>（ ）の かんじを かこう</p>
      <HandwritingPad key={state.index} disabled={state.phase !== 'asking'} onSubmit={submit} />
      {feedback && (
        <div className="feedback" role="status">
          {feedback.result.ok ? <p className="ok">〇 せいかい！</p> : <p className="ng">✕ ざんねん</p>}
          {feedback.result.reason === 'stroke-count' && (
            <p>かくすうが ちがうよ（てほんは {model.pts.length}かく）</p>
          )}
          <p>せいかいは</p>
          <p className="big-kanji" style={{ fontSize: '4rem', margin: 0 }}>{q.example.char}</p>
          <KanjiOverlay strokes={model} drawn={feedback.drawn} badStrokes={feedback.result.badStrokes} />
          <button type="button" className="btn primary" onClick={next}>
            つぎへ
          </button>
        </div>
      )}
    </main>
  )
}
