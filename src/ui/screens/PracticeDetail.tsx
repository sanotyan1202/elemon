import { Link, Navigate, useParams } from 'react-router-dom'
import { toDisplayParts } from '../../core/sentence'
import type { Grade } from '../../core/types'
import { useApp } from '../AppContext'
import { parseGrade } from '../grade'
import { SentenceView } from '../SentenceView'
import { useGradeData } from '../useGradeData'

export default function PracticeDetail() {
  const { grade: g, char } = useParams()
  const grade = parseGrade(g)
  if (!grade || !char) return <Navigate to="/practice" replace />
  return <Detail grade={grade} char={char} />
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
        {kanji.readings.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      <h2>れいぶん</h2>
      {examples.length === 0 && <p>れいぶんは まだ ないよ</p>}
      {examples.map((ex) => (
        <SentenceView key={ex.id} parts={toDisplayParts(ex, 'read', grade, gradeMap)} />
      ))}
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
