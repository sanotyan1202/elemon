import { Link } from 'react-router-dom'
import type { SessionState } from '../../core/testSession'
import { scoreOf } from '../../core/testSession'

export default function TestResult({ state, saveFailed = false }: { state: SessionState; saveFailed?: boolean }) {
  const { score, max } = scoreOf(state)
  return (
    <main className="screen">
      <h1>けっか</h1>
      <p className="score">{score}てん / {max}てん</p>
      {saveFailed && <p className="notice">きろくを のこせなかったよ</p>}
      <ol className="result-list">
        {state.answers.map((a) => (
          <li key={a.questionId} className={a.correct ? 'ok' : 'ng'}>
            <span className="mark">{a.correct ? '〇' : '✕'}</span> {a.char}
          </li>
        ))}
      </ol>
      <nav className="menu">
        <Link className="btn" to="/test">もういちど</Link>
        <Link className="btn" to="/">ホームへ</Link>
      </nav>
    </main>
  )
}
