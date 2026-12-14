import { Link, Navigate, useParams } from 'react-router-dom'
import { useGradeData } from '../useGradeData'
import { parseGrade } from '../grade'

export default function PracticeList() {
  const grade = parseGrade(useParams().grade)
  if (!grade) return <Navigate to="/practice" replace />
  return <List grade={grade} />
}

function List({ grade }: { grade: 1 | 2 | 3 | 4 | 5 | 6 }) {
  const { data, failed } = useGradeData(grade)
  if (failed) {
    return (
      <main className="screen">
        <Link className="back" to="/practice">もどる</Link>
        <p className="notice">かんじを よみこめなかったよ</p>
      </main>
    )
  }
  if (!data) return <main className="screen"><p>よみこみちゅう…</p></main>
  return (
    <main className="screen">
      <Link className="back" to="/practice">もどる</Link>
      <h1>{grade}ねんせいの かんじ</h1>
      <nav className="kanji-grid">
        {data.kanji.map((k) => (
          <Link key={k.char} className="btn kanji-cell" to={`/practice/${grade}/${encodeURIComponent(k.char)}`}>
            {k.char}
          </Link>
        ))}
      </nav>
    </main>
  )
}
