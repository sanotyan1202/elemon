import { Link, Navigate, useParams } from 'react-router-dom'
import { useApp } from '../AppContext'
import { useStageProgress } from '../useStages'

export default function StageDetail() {
  const { stages } = useApp()
  const id = useParams().id ?? ''
  const progress = useStageProgress()
  const bossGrade = stages.find((g) => g.bossId === id)
  const stage = stages.flatMap((g) => g.stages).find((s) => s.id === id)
  if (!bossGrade && !stage) return <Navigate to="/stages" replace />
  if (!progress) return <main className="screen"><p>よみこみちゅう…</p></main>
  const p = progress.get(id)
  const scoreLine = (best: number) => (best >= 100 ? `さいこう 100てん ★` : `さいこう ${best}てん`)

  if (bossGrade) {
    const allCleared = bossGrade.stages.every((s) => progress.get(s.id)?.clearedAt != null)
    const left = bossGrade.stages.filter((s) => progress.get(s.id)?.clearedAt == null).length
    return (
      <main className="screen">
        <Link className="back" to="/stages">ステージへ</Link>
        <h1>{bossGrade.grade}ねんせいの ボス{p?.clearedAt != null ? ' ★' : ''}</h1>
        {allCleared ? (
          <Link className="btn primary" to={`/stages/${id}/boss`}>ちょうせん</Link>
        ) : (
          <p className="boss-locked">ステージを ぜんぶ クリアすると ちょうせん できるよ（あと {left}こ）</p>
        )}
      </main>
    )
  }

  return (
    <main className="screen">
      <Link className="back" to="/stages">ステージへ</Link>
      <h1>{stage!.grade}ねんせい ステージ {stage!.index + 1}{p?.clearedAt != null ? ' ★' : ''}</h1>
      <ul className="stage-chars" aria-label="このステージの かんじ">
        {stage!.chars.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <nav className="menu">
        <Link className="btn" to={`/stages/${id}/practice`}>
          れんしゅう
          <small>さいこう {p?.bestPractice ?? 0}/{stage!.chars.length}</small>
        </Link>
        <Link className="btn" to={`/stages/${id}/read`}>
          よみテスト
          <small>{scoreLine(p?.bestRead ?? 0)}</small>
        </Link>
        <Link className="btn" to={`/stages/${id}/write`}>
          かきテスト
          <small>{scoreLine(p?.bestWrite ?? 0)}</small>
        </Link>
      </nav>
    </main>
  )
}
