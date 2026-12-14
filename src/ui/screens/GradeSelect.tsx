import { Link } from 'react-router-dom'

const GRADES = [1, 2, 3, 4, 5, 6]

export default function GradeSelect() {
  return (
    <main className="screen">
      <Link className="back" to="/">ホームへ</Link>
      <h1>なんねんせいの テスト？</h1>
      <nav className="menu">
        {GRADES.map((g) => (
          <Link key={g} className="btn" to={`/test/${g}`}>{g}ねん</Link>
        ))}
      </nav>
    </main>
  )
}