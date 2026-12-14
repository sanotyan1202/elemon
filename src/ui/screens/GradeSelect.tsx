import { Link } from 'react-router-dom'

const GRADES = [1, 2, 3, 4, 5, 6]

export default function GradeSelect({
  basePath = '/test',
  title = 'なんねんせいの テスト？',
}: {
  basePath?: string
  title?: string
}) {
  return (
    <main className="screen">
      <Link className="back" to="/">ホームへ</Link>
      <h1>{title}</h1>
      <nav className="menu">
        {GRADES.map((g) => (
          <Link key={g} className="btn" to={`${basePath}/${g}`}>{g}ねん</Link>
        ))}
      </nav>
    </main>
  )
}