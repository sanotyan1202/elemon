import { Link, Navigate, useParams } from 'react-router-dom'
import { parseGrade } from '../grade'

export default function TestTypeSelect() {
  const grade = parseGrade(useParams().grade)
  if (!grade) return <Navigate to="/test" replace />
  return (
    <main className="screen">
      <Link className="back" to="/test">もどる</Link>
      <h1>{grade}ねん</h1>
      <nav className="menu">
        <Link className="btn" to={`/test/${grade}/read`}>よみ</Link>
        <button className="btn" type="button" disabled>
          かき
          <small>じゅんびちゅう</small>
        </button>
      </nav>
    </main>
  )
}