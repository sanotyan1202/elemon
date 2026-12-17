import { Link, Navigate, useParams } from 'react-router-dom'
import { areaOf } from '../../core/art'
import { isStageLocked } from '../../core/roads'
import { useApp } from '../AppContext'
import { useKanjiText } from '../KanjiText'
import { worldName } from '../labels'
import { clearedSet, useStageProgress } from '../useStages'

/** その エリアの マップを ぼかして うしろに しく */
function Backdrop({ src }: { src: string | null }) {
  return src ? <div className="scene-backdrop" aria-hidden="true" style={{ backgroundImage: `url(${src})` }} /> : null
}

/**
 * ステージ・ボスの ページ（/stages/:id）。開いていれば すぐ バトルへ（マップの 点からも 直接 バトルへ 行く）。
 * とじていれば「まえの ステージを クリアすると いけるよ」「ステージを ぜんぶ クリアすると…」を 見せるだけ
 */
export default function StageDetail() {
  const { stages, art } = useApp()
  const id = useParams().id ?? ''
  const progress = useStageProgress()
  const t = useKanjiText()
  const bossGrade = stages.find((g) => g.bossId === id)
  const stage = stages.flatMap((g) => g.stages).find((s) => s.id === id)
  if (!bossGrade && !stage) return <Navigate to="/stages" replace />
  if (!progress) return <main className="screen"><p>よみこみちゅう…</p></main>
  const backdrop = <Backdrop src={areaOf(art, bossGrade?.grade ?? stage!.grade)?.mapBg ?? null} />

  if (bossGrade) {
    const left = bossGrade.stages.filter((s) => progress.get(s.id)?.clearedAt == null).length
    if (left === 0) return <Navigate to={`/stages/${id}/boss`} replace />
    return (
      <main className="screen stage-detail">
        {backdrop}
        <Link className="back" to="/stages">ステージへ</Link>
        <h1>{t(`${worldName(bossGrade.grade)}の ボス`)}</h1>
        <p className="boss-locked">{t(`ステージを ぜんぶ クリアすると ちょうせん できるよ（あと ${left}{個|こ}）`)}</p>
      </main>
    )
  }

  if (!isStageLocked(stages, id, clearedSet(progress))) return <Navigate to={`/stages/${id}/battle`} replace />
  return (
    <main className="screen stage-detail">
      {backdrop}
      <Link className="back" to="/stages">ステージへ</Link>
      <h1>{t(`${worldName(stage!.grade)} ステージ ${stage!.index + 1}`)}</h1>
      <p className="boss-locked stage-locked">{t('{前|まえ}の ステージを クリアすると {行|い}けるよ')}</p>
    </main>
  )
}
