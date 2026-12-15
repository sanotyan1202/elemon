import { useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { judge, type JudgeResult } from '../../core/handwriting/judge'
import { toDisplayParts } from '../../core/sentence'
import type { Point, StrokeSet } from '../../core/strokes'
import type { SessionQuestion } from '../../core/testSession'
import { questionId, type Grade } from '../../core/types'
import { HandwritingPad } from '../HandwritingPad'
import { HandwritingFeedback } from '../HandwritingFeedback'
import { SentenceView } from '../SentenceView'
import { useApp } from '../AppContext'
import { TestBattle, useTestEnemy } from '../TestBattle'
import { parseGrade } from '../grade'
import { useBgm } from '../useSound'
import { useStrokes } from '../useStrokes'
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
  const { strokes, failed, loading } = useStrokes(grade)

  if (loading) return <main className="screen"><p>よみこみちゅう…</p></main>
  if (failed || !strokes) return <Notice>もんだいを よみこめなかったよ</Notice>
  return <Loader grade={grade} strokes={strokes} />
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
  const { state, answer, next, saveFailed, growth } = useTestRunner(grade, 'write', questions)
  const enemy = useTestEnemy(grade)
  useBgm(state.phase === 'finished' ? undefined : 'battle')
  const [attempt, setAttempt] = useState<{ index: number; drawn: Point[][]; result: JudgeResult } | null>(null)

  if (state.phase === 'finished') return <TestResult state={state} saveFailed={saveFailed} enemy={enemy} growth={growth} />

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
      <div className="test-head">
        <Link className="back" to="/">ホームへ</Link>
        <p className="progress">{state.index + 1} / {state.questions.length} もんめ</p>
      </div>
      <TestBattle enemy={enemy} answers={state.answers} phase={state.phase} />
      <SentenceView parts={toDisplayParts(q.example, 'write', grade, gradeMap)} />
      <p>（ ）の かんじを かこう</p>
      {feedback ? (
        <HandwritingFeedback
          result={feedback.result}
          okText="〇 せいかい！"
          ngText="✕ ざんねん"
          model={model}
          drawn={feedback.drawn}
          answer={q.example.char}
        >
          <button type="button" className="btn primary" onClick={next}>
            つぎへ
          </button>
        </HandwritingFeedback>
      ) : (
        <HandwritingPad key={state.index} compact disabled={state.phase !== 'asking'} onSubmit={submit} />
      )}
    </main>
  )
}
