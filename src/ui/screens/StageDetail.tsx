import { Link, Navigate, useParams } from 'react-router-dom'
import { areaOf } from '../../core/art'
import { practiceCleared, practiceNeed } from '../../core/growth'
import { useApp } from '../AppContext'
import { battleName, LABELS } from '../labels'
import { isStageLocked } from '../../core/roads'
import { clearedSet, useStageProgress } from '../useStages'

/** その エリアの マップを ぼかして うしろに しく */
function Backdrop({ src }: { src: string | null }) {
  return src ? <div className="scene-backdrop" aria-hidden="true" style={{ backgroundImage: `url(${src})` }} /> : null
}

export default function StageDetail() {
  const { stages, art } = useApp()
  const id = useParams().id ?? ''
  const progress = useStageProgress()
  const bossGrade = stages.find((g) => g.bossId === id)
  const stage = stages.flatMap((g) => g.stages).find((s) => s.id === id)
  if (!bossGrade && !stage) return <Navigate to="/stages" replace />
  if (!progress) return <main className="screen"><p>よみこみちゅう…</p></main>
  const p = progress.get(id)
  const backdrop = <Backdrop src={areaOf(art, bossGrade?.grade ?? stage!.grade)?.mapBg ?? null} />
  const scoreLine = (best: number) => (best >= 100 ? `さいこう 100てん ★` : `さいこう ${best}てん`)

  if (bossGrade) {
    const allCleared = bossGrade.stages.every((s) => progress.get(s.id)?.clearedAt != null)
    const left = bossGrade.stages.filter((s) => progress.get(s.id)?.clearedAt == null).length
    return (
      <main className="screen stage-detail">
        {backdrop}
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

  const title = `${stage!.grade}ねんせい ステージ ${stage!.index + 1}`
  if (isStageLocked(stages, id, clearedSet(progress))) {
    return (
      <main className="screen stage-detail">
        {backdrop}
        <Link className="back" to="/stages">ステージへ</Link>
        <h1>{title}</h1>
        <p className="boss-locked stage-locked">まえの ステージを クリアすると いけるよ</p>
      </main>
    )
  }

  const total = stage!.chars.length
  // 今までの練習の さいこう が 8割以上なら、クリア済み（やり直さなくてよい）
  const practiceDone = practiceCleared(p?.bestPractice ?? 0, total)
  const test = (type: 'read' | 'write', label: string, best: number) =>
    practiceDone ? (
      <Link className="btn" to={`/stages/${id}/${type}`}>
        {label}
        <small>{scoreLine(best)}</small>
      </Link>
    ) : (
      <button type="button" className="btn" disabled>
        {label}
        <small>{scoreLine(best)}</small>
      </button>
    )

  return (
    <main className="screen stage-detail">
      {backdrop}
      <Link className="back" to="/stages">ステージへ</Link>
      <h1>{title}{p?.clearedAt != null ? ' ★' : ''}</h1>
      <nav className="menu">
        <Link className={practiceDone ? 'btn' : 'btn primary'} to={`/stages/${id}/practice`}>
          {LABELS.practice}{practiceDone ? ' ★' : ''}
          <small>さいこう {p?.bestPractice ?? 0}/{total}</small>
        </Link>
        {practiceDone ? (
          <p className="practice-cleared">{`${LABELS.practice} クリア！ ${LABELS.battle}に ちょうせん できるよ`}</p>
        ) : (
          <p className="boss-locked">{`${LABELS.practice}を クリアすると ちょうせん できるよ（${practiceNeed(total)}もじ いじょう せいこう）`}</p>
        )}
        {test('read', battleName('read'), p?.bestRead ?? 0)}
        {test('write', battleName('write'), p?.bestWrite ?? 0)}
      </nav>
    </main>
  )
}
