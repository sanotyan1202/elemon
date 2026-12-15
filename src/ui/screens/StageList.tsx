import { Link } from 'react-router-dom'
import { useApp } from '../AppContext'
import { isCleared, useStageProgress } from '../useStages'

export default function StageList() {
  const { stages, availableGrades } = useApp()
  const progress = useStageProgress()
  if (!progress) return <main className="screen"><p>よみこみちゅう…</p></main>
  const grades = stages.filter((g) => availableGrades.includes(g.grade))
  return (
    <main className="screen">
      <Link className="back" to="/">ホームへ</Link>
      <h1>ステージ</h1>
      {grades.map((g) => {
        const left = g.stages.filter((s) => !isCleared(progress, s.id)).length
        const bossCleared = isCleared(progress, g.bossId)
        return (
          <section key={g.grade} className="stage-grade">
            <h2>{g.grade}ねんせい</h2>
            <nav className="stage-grid">
              {g.stages.map((s) => (
                <Link key={s.id} className="btn stage-cell" to={`/stages/${s.id}`} aria-label={`ステージ ${s.index + 1}${isCleared(progress, s.id) ? ' クリア' : ''}`}>
                  <span>{s.index + 1}</span>
                  {isCleared(progress, s.id) && <span className="stage-star" aria-hidden="true">★</span>}
                </Link>
              ))}
            </nav>
            {left === 0 ? (
              <Link className="btn boss-btn" to={`/stages/${g.bossId}`}>
                ボス{bossCleared ? ' ★' : ''}
              </Link>
            ) : (
              <p className="boss-locked">
                ボス: ステージを ぜんぶ クリアすると ちょうせん できるよ（あと {left}こ）
              </p>
            )}
          </section>
        )
      })}
    </main>
  )
}
