import { Link, Navigate, useParams } from 'react-router-dom'
import { areaOf, formArt, stageEnemyPool } from '../../core/art'
import { gradeArtUrls } from '../../core/artCache'
import { practiceCleared, practiceNeed } from '../../core/growth'
import type { QuestionType } from '../../core/types'
import { stageDefeated } from '../../storage/db'
import { useApp } from '../AppContext'
import { battleName, LABELS, worldName } from '../labels'
import { MonsterImage } from '../MonsterImage'
import { isStageLocked } from '../../core/roads'
import { useWarmArt } from '../useArtWarm'
import { useCreatures } from '../useCreatures'
import { useMonster } from '../useMonster'
import { clearedSet, useStageProgress } from '../useStages'
import { UNKNOWN_NAME } from './Zukan'

/** その エリアの マップを ぼかして うしろに しく */
function Backdrop({ src }: { src: string | null }) {
  return src ? <div className="scene-backdrop" aria-hidden="true" style={{ backgroundImage: `url(${src})` }} /> : null
}

export default function StageDetail() {
  const { stages, art } = useApp()
  const id = useParams().id ?? ''
  const progress = useStageProgress()
  const creatures = useCreatures()
  const bossGrade = stages.find((g) => g.bossId === id)
  const stage = stages.flatMap((g) => g.stages).find((s) => s.id === id)
  // この ワールドの 敵・ボス・背景の 絵を 先に 読んでおく（バトルの まえに）
  const { profile } = useMonster()
  const warmGrade = bossGrade?.grade ?? stage?.grade
  useWarmArt(warmGrade ? gradeArtUrls(art, warmGrade, profile?.species ?? null) : [])
  if (!bossGrade && !stage) return <Navigate to="/stages" replace />
  if (!progress) return <main className="screen"><p>よみこみちゅう…</p></main>
  const p = progress.get(id)
  const backdrop = <Backdrop src={areaOf(art, bossGrade?.grade ?? stage!.grade)?.mapBg ?? null} />

  if (bossGrade) {
    const allCleared = bossGrade.stages.every((s) => progress.get(s.id)?.clearedAt != null)
    const left = bossGrade.stages.filter((s) => progress.get(s.id)?.clearedAt == null).length
    return (
      <main className="screen stage-detail">
        {backdrop}
        <Link className="back" to="/stages">ステージへ</Link>
        <h1>{`${worldName(bossGrade.grade)}の ボス`}{p?.clearedAt != null ? ' ★' : ''}</h1>
        {allCleared ? (
          <Link className="btn primary" to={`/stages/${id}/boss`}>ちょうせん</Link>
        ) : (
          <p className="boss-locked">ステージを ぜんぶ クリアすると ちょうせん できるよ（あと {left}こ）</p>
        )}
      </main>
    )
  }

  const title = `${worldName(stage!.grade)} ステージ ${stage!.index + 1}`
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
  const grade = stages.find((g) => g.grade === stage!.grade)!
  const owned = new Set(creatures?.records.map((r) => r.id) ?? [])
  // そのバトルで 出る敵（なかまに した子は 姿、まだの子は 影）
  const pool = (type: QuestionType) => {
    const list = stageEnemyPool(art, stage!.grade, stage!.index, grade.stages.length, type)
    if (list.length === 0) return null
    return (
      <span className="battle-pool" aria-label={`${battleName(type)}で でる てき`}>
        {list.map((c) => {
          const met = owned.has(c.id)
          return (
            <span key={c.id} className="battle-pool__item">
              <MonsterImage
                art={met ? formArt(c, 1) : { ...formArt(c, 1), name: UNKNOWN_NAME }}
                facing="right"
                className={met ? undefined : 'silhouette'}
              />
            </span>
          )
        })}
      </span>
    )
  }
  const test = (type: QuestionType, label: string) => {
    const body = (
      <>
        {label}
        <small>{stageDefeated(p, type) ? 'たおした ★' : 'まだ たおして いないよ'}</small>
        {pool(type)}
      </>
    )
    return practiceDone ? (
      <Link className="btn btn--battle" to={`/stages/${id}/${type}`}>
        {body}
      </Link>
    ) : (
      <button type="button" className="btn btn--battle" disabled>
        {body}
      </button>
    )
  }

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
        {test('read', battleName('read'))}
        {test('write', battleName('write'))}
      </nav>
    </main>
  )
}
