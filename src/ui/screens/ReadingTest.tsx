import { Link, Navigate, useParams } from 'react-router-dom'
import { makeReadingChoices } from '../../core/choices'
import { answerReading } from '../../core/reading'
import { toDisplayParts } from '../../core/sentence'
import type { SessionQuestion } from '../../core/testSession'
import { questionId, type Grade } from '../../core/types'
import { SentenceView } from '../SentenceView'
import { useApp } from '../AppContext'
import { TestBattle, useTestEnemy } from '../TestBattle'
import { parseGrade } from '../grade'
import { useBgm } from '../useSound'
import { useTestQuestions, useTestRunner } from '../useTestRunner'
import TestResult from './TestResult'

export default function ReadingTest() {
  const grade = parseGrade(useParams().grade)
  if (!grade) return <Navigate to="/test" replace />
  return <Loader grade={grade} />
}

function Loader({ grade }: { grade: Grade }) {
  const { rng } = useApp()
  const { questions, failed } = useTestQuestions(grade, 'read', (example, data) => ({
    questionId: questionId(example.id, 'read'),
    example,
    choices: makeReadingChoices(example, data.kanji, rng),
  }))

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
  const { gradeMap } = useApp()
  const { state, answer, next, saveFailed, growth } = useTestRunner(grade, 'read', questions)
  const enemy = useTestEnemy(grade)
  useBgm(state.phase === 'finished' ? undefined : 'battle')

  if (state.phase === 'finished') return <TestResult state={state} saveFailed={saveFailed} enemy={enemy} growth={growth} />

  const q = state.questions[state.index]
  const correctReading = answerReading(q.example)
  const last = state.answers[state.answers.length - 1]
  const given = state.phase === 'feedback' ? last.given : null

  const choose = (choice: string) => answer(choice, choice === correctReading)

  return (
    <main className="screen">
      <div className="test-head">
        <Link className="back" to="/">ホームへ</Link>
        <p className="progress">{state.index + 1} / {state.questions.length} もんめ</p>
      </div>
      <TestBattle enemy={enemy} answers={state.answers} phase={state.phase} />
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
          <button type="button" className="btn primary" onClick={next}>
            つぎへ
          </button>
        </div>
      )}
    </main>
  )
}
