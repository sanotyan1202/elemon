import { useLayoutEffect, useMemo, useRef, type CSSProperties, type RefObject } from 'react'
import { Link } from 'react-router-dom'
import { areaOf } from '../../core/art'
import { gradeArtUrls } from '../../core/artCache'
import type { Species } from '../../core/monster'
import { isUnlocked, nextStageOf, roadOf } from '../../core/roads'
import type { GradeStages } from '../../core/stages'
import type { Grade } from '../../core/types'
import type { StageProgress } from '../../storage/db'
import { useApp } from '../AppContext'
import { useKanjiText } from '../KanjiText'
import { worldName } from '../labels'
import { FOG_H, layoutArea, MAP_W, type MapPoint } from '../mapLayout'
import { MonsterImage } from '../MonsterImage'
import { useWarmArtOnVisible } from '../useArtWarm'
import { useCompanion } from '../useCompanion'
import { useMonster } from '../useMonster'
import { clearedSet, isCleared, useStageProgress } from '../useStages'
import { companionFacing } from './CompanionSelect'
import './WorldMap.css'

const GRADES: Grade[] = [1, 2, 3, 4, 5, 6]

/**
 * 相棒が立つ点: あそべる学年を 1年から順に見て、あそべて まだクリアしていない ステージ（道の いちばん先）。
 * その学年のステージが ぜんぶクリアで ボスがまだなら ボス。ぜんぶ おわっていれば さいごの ボス。
 */
export function currentNodeId(grades: GradeStages[], progress: Map<string, StageProgress>): string | null {
  const cleared = clearedSet(progress)
  for (const g of grades) {
    const next = nextStageOf(g, cleared)
    if (next) return next
    if (!isCleared(progress, g.bossId)) return g.bossId
  }
  return grades.length > 0 ? grades[grades.length - 1].bossId : null
}

const pos = (p: MapPoint, height: number): CSSProperties => ({
  left: `${(p.x / MAP_W) * 100}%`,
  top: `${(p.y / height) * 100}%`,
})

function Castle() {
  return (
    <svg className="map-boss__icon" viewBox="0 0 48 48" aria-hidden="true">
      <path d="M6 44V20h6v5h5v-9h-3V8h4v3h3V8h6v3h3V8h4v8h-3v9h5v-5h6v24H29V34a5 5 0 0 0-10 0v10Z" />
      <path className="map-boss__flag" d="M23 8V1l8 3-8 3" />
    </svg>
  )
}

function Lock() {
  return (
    <svg className="map-lock" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 10V7a5 5 0 0 1 10 0v3" fill="none" strokeWidth="3" />
      <rect x="4" y="10" width="16" height="12" rx="3" />
    </svg>
  )
}

function Flag() {
  return (
    <svg className="map-flag" viewBox="0 0 20 28" aria-hidden="true">
      <path className="map-flag__pole" d="M3 2v25" />
      <path className="map-flag__cloth" d="M4 3h13l-4 5 4 5H4Z" />
    </svg>
  )
}

interface AreaProps {
  grade: Grade
  name: string | null
  bg: string | null
  data: GradeStages | null
  progress: Map<string, StageProgress>
  currentId: string | null
  companion: ReturnType<typeof useCompanion>
  currentRef: RefObject<HTMLLIElement | null>
  /** 最初に えらんだ子（レアモンスターの 絵を 先に 読むため） */
  starter: Species | null
}

function Area({ grade, name, bg, data, progress, currentId, companion, currentRef, starter }: AreaProps) {
  const { art } = useApp()
  const t = useKanjiText()
  // この ワールドが 見えたら 敵・ボス・背景の 絵を 先に 読んでおく
  const sectionRef = useRef<HTMLElement | null>(null)
  const warmUrls = useMemo(() => (data ? gradeArtUrls(art, grade, starter) : []), [art, grade, starter, data])
  useWarmArtOnVisible(sectionRef, warmUrls)
  const road = useMemo(() => (data ? roadOf(data) : null), [data])
  const layout = useMemo(() => (road ? layoutArea(road) : null), [road])
  const cleared = useMemo(() => clearedSet(progress), [progress])
  const height = layout ? layout.height : FOG_H
  const titleId = `map-area-${grade}`
  const roadPath = layout ? layout.path : `M180 ${FOG_H} L180 0`
  const left = data ? data.stages.filter((s) => !isCleared(progress, s.id)).length : 0

  const companionOn = (id: string) =>
    companion && id === currentId ? (
      <div className="map-companion" aria-hidden="true">
        <MonsterImage art={companion.entry} facing={companionFacing(companion.creature, companion.entry)} />
      </div>
    ) : null

  return (
    <section
      ref={sectionRef}
      className={`map-area map-area--g${grade}${data ? '' : ' map-area--fog'}`}
      aria-labelledby={titleId}
      style={{ aspectRatio: `${MAP_W} / ${height}` }}
    >
      {bg && <img className="map-area__bg" src={bg} alt="" loading="lazy" decoding="async" draggable={false} />}
      <svg className="map-road" viewBox={`0 0 ${MAP_W} ${height}`} preserveAspectRatio="none" aria-hidden="true">
        <path className="map-road__edge" d={roadPath} />
        <path className="map-road__dirt" d={roadPath} />
        <path className="map-road__dash" d={roadPath} />
      </svg>

      {data && layout && road && (
        <ol className="map-nodes">
          {data.stages.map((s, i) => {
            const done = cleared.has(s.id)
            const locked = !isUnlocked(s.id, cleared, road)
            const here = s.id === currentId
            return (
              <li key={s.id} className="map-spot" style={pos(layout.nodes[i], height)} ref={here ? currentRef : undefined}>
                {companionOn(s.id)}
                {/* 開いていれば すぐ バトル。とじていれば ステージの ページ（いけないよ の 案内） */}
                <Link
                  className={`map-node${done ? ' map-node--cleared' : ''}${locked ? ' map-node--locked' : ''}${here ? ' map-node--here' : ''}`}
                  to={locked ? `/stages/${s.id}` : `/stages/${s.id}/battle`}
                  aria-label={`ステージ ${s.index + 1}${locked ? ' ロック' : ''}${done ? ' クリア' : ''}${here ? ' いま ここ' : ''}`}
                >
                  <span className="map-node__num">{s.index + 1}</span>
                  {done && <span className="map-node__star" aria-hidden="true">★</span>}
                  {locked && <Lock />}
                </Link>
                {done && <Flag />}
              </li>
            )
          })}
          {(() => {
            const id = data.bossId
            const cleared = isCleared(progress, id)
            const locked = left > 0
            const here = id === currentId
            return (
              <li className="map-spot map-spot--boss" style={pos(layout.nodes[layout.nodes.length - 1], height)} ref={here ? currentRef : undefined}>
                {companionOn(id)}
                <Link
                  className={`map-boss${locked ? ' map-boss--locked' : ''}${cleared ? ' map-boss--cleared' : ''}${here ? ' map-node--here' : ''}`}
                  to={locked ? `/stages/${id}` : `/stages/${id}/boss`}
                  aria-label={`ボス${locked ? ' ロック' : ''}${cleared ? ' クリア' : ''}${here ? ' いま ここ' : ''}`}
                >
                  <Castle />
                  {locked && <Lock />}
                  {cleared && <span className="map-node__star" aria-hidden="true">★</span>}
                </Link>
                <span className="map-boss__label" aria-hidden="true">
                  {locked ? t(`ボス（あと ${left}{個|こ}）`) : 'ボス'}
                </span>
              </li>
            )
          })()}
        </ol>
      )}

      {!data && (
        <div className="map-fog">
          <p className="map-fog__text">{t('{準備中|じゅんびちゅう}')}</p>
        </div>
      )}

      <h2 className="map-banner" id={titleId}>
        <span className="map-banner__grade">{t(worldName(grade))}</span>
        {name && ' '}
        {name && <span className="map-banner__name">{t(name)}</span>}
      </h2>
    </section>
  )
}

export default function StageList() {
  const { stages, availableGrades, art } = useApp()
  const progress = useStageProgress()
  const companion = useCompanion()
  const { profile } = useMonster()
  const currentRef = useRef<HTMLLIElement | null>(null)

  const playable = useMemo(
    () => stages.filter((g) => availableGrades.includes(g.grade)).sort((a, b) => a.grade - b.grade),
    [stages, availableGrades],
  )
  const currentId = progress ? currentNodeId(playable, progress) : null

  // 開いたら いまの場所まで スクロール（1回だけ）
  const scrolled = useRef(false)
  useLayoutEffect(() => {
    if (scrolled.current || !currentRef.current) return
    scrolled.current = true
    currentRef.current.scrollIntoView?.({ block: 'center' })
  }, [currentId])

  if (!progress) return <main className="screen"><p>よみこみちゅう…</p></main>

  // 上が 6年、下が 1年（下から 上へ のぼっていく）
  return (
    <main className="world-map">
      <header className="map-header">
        <Link className="map-header__back" to="/">ホームへ</Link>
        <h1 className="map-header__title">ステージ</h1>
      </header>
      <div className="map-world">
        {[...GRADES].reverse().map((grade) => {
          const area = areaOf(art, grade)
          return (
            <Area
              key={grade}
              grade={grade}
              name={area?.name ?? null}
              bg={area?.mapBg ?? null}
              data={playable.find((g) => g.grade === grade) ?? null}
              progress={progress}
              currentId={currentId}
              companion={companion}
              currentRef={currentRef}
              starter={profile?.species ?? null}
            />
          )
        })}
      </div>
    </main>
  )
}
