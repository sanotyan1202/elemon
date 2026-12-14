import { Link } from 'react-router-dom'
import type { Grade } from '../../core/types'
import { useApp } from '../AppContext'

const GRADES: Grade[] = [1, 2, 3, 4, 5, 6]

export default function GradeSelect({
  basePath = '/test',
  title = 'なんねんせいの テスト？',
}: {
  basePath?: string
  title?: string
}) {
  const { availableGrades } = useApp()
  return (
    <main className="screen">
      <Link className="back" to="/">ホームへ</Link>
      <h1>{title}</h1>
      <nav className="menu">
        {GRADES.map((g) =>
          availableGrades.includes(g) ? (
            <Link key={g} className="btn" to={`${basePath}/${g}`}>{g}ねん</Link>
          ) : (
            <button key={g} type="button" className="btn" disabled>
              {g}ねんせい<small>じゅんびちゅう</small>
            </button>
          ),
        )}
      </nav>
    </main>
  )
}
