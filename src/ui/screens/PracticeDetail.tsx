import { useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { judge, type JudgeResult } from '../../core/handwriting/judge'
import { displayReading } from '../../core/reading'
import { toDisplayParts } from '../../core/sentence'
import type { Point } from '../../core/strokes'
import type { Grade } from '../../core/types'
import { useApp } from '../AppContext'
import { parseGrade } from '../grade'
import { HandwritingPad } from '../HandwritingPad'
import { HandwritingFeedback } from '../HandwritingFeedback'
import { TracePad, type TraceReport } from '../TracePad'
import { SentenceView } from '../SentenceView'
import { useGradeData } from '../useGradeData'
import { useStrokes } from '../useStrokes'

export default function PracticeDetail() {
  const { grade: g, char } = useParams()
  const grade = parseGrade(g)
  if (!grade || !char) return <Navigate to="/practice" replace />
  return <Detail grade={grade} char={char} />
}

function Tracing({ grade, char }: { grade: Grade; char: string }) {
  const { strokes, loading } = useStrokes(grade)
  const [withGuide, setWithGuide] = useState(true)
  const [round, setRound] = useState(0)
  const [attempt, setAttempt] = useState<{ drawn: Point[][]; result: JudgeResult } | null>(null)
  const [traced, setTraced] = useState<TraceReport | null>(null)
  const retry = () => {
    setTraced(null)
    setRound((r) => r + 1)
  }
  const choose = (guided: boolean) => {
    setWithGuide(guided)
    setAttempt(null)
    setTraced(null)
    setRound((r) => r + 1)
  }

  if (loading) return <p>よみこみちゅう…</p>
  const model = strokes?.[char]
  if (!model) return <p className="notice">かく れんしゅうは じゅんびちゅう</p>

  return (
    <div className="tracing">
      <div className="pager">
        <button type="button" className="btn" aria-pressed={withGuide} onClick={() => choose(true)}>
          てほん あり
        </button>
        <button type="button" className="btn" aria-pressed={!withGuide} onClick={() => choose(false)}>
          てほん なし
        </button>
      </div>
      {withGuide ? (
        <div className="tracing__guided">
          <TracePad key={round} model={model} onDone={setTraced} onRetry={retry} />
          {traced && (
            <p className={traced.mistakes === 0 && !traced.assisted ? 'feedback ok' : 'feedback ng'} role="status">
              {traced.mistakes === 0 && !traced.assisted ? '〇 できた！' : '✕ まちがいが あったよ'}
            </p>
          )}
        </div>
      ) : attempt ? (
        <HandwritingFeedback
          result={attempt.result}
          okText="〇 できた！"
          ngText="✕ もういちど"
          model={model}
          drawn={attempt.drawn}
        >
          <button
            type="button"
            className="btn primary"
            onClick={() => {
              setAttempt(null)
              setRound((r) => r + 1)
            }}
          >
            もういちど
          </button>
        </HandwritingFeedback>
      ) : (
        <HandwritingPad
          key={round}
          onSubmit={(drawn) => setAttempt({ drawn, result: judge(drawn, model.pts) })}
        />
      )}
    </div>
  )
}

function Detail({ grade, char }: { grade: Grade; char: string }) {
  const { gradeMap } = useApp()
  const { data, failed } = useGradeData(grade)
  const listPath = `/practice/${grade}`

  if (failed) {
    return (
      <main className="screen">
        <Link className="back" to={listPath}>もどる</Link>
        <p className="notice">かんじを よみこめなかったよ</p>
      </main>
    )
  }
  if (!data) return <main className="screen"><p>よみこみちゅう…</p></main>

  const index = data.kanji.findIndex((k) => k.char === char)
  if (index < 0) return <Navigate to={listPath} replace />
  const kanji = data.kanji[index]
  const prev = data.kanji[index - 1]
  const next = data.kanji[index + 1]
  const to = (c: string) => `${listPath}/${encodeURIComponent(c)}`
  const examples = data.examples.filter((ex) => ex.char === char)

  return (
    <main className="screen">
      <Link className="back" to={listPath}>いちらんへ</Link>
      <p className="kanji-big" aria-label={`かんじ ${kanji.char}`}>{kanji.char}</p>
      <h2>よみかた</h2>
      <ul className="readings">
        {[...kanji.readings, ...(kanji.extraReadings ?? [])].map((r) => (
          <li key={r}>{displayReading(r)}</li>
        ))}
      </ul>
      <h2>れいぶん</h2>
      {examples.length === 0 && <p>れいぶんは まだ ないよ</p>}
      {examples.map((ex) => (
        <SentenceView key={ex.id} parts={toDisplayParts(ex, 'read', grade, gradeMap)} />
      ))}
      <h2>かいて みよう</h2>
      <Tracing key={char} grade={grade} char={char} />
      <div className="pager">
        {prev ? (
          <Link className="btn" to={to(prev.char)}>まえ</Link>
        ) : (
          <button type="button" className="btn" disabled>まえ</button>
        )}
        {next ? (
          <Link className="btn" to={to(next.char)}>つぎ</Link>
        ) : (
          <button type="button" className="btn" disabled>つぎ</button>
        )}
      </div>
    </main>
  )
}
