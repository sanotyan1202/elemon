import { Link } from 'react-router-dom'
import { creature, formArt } from '../../core/art'
import { formOf } from '../../core/growth'
import { useApp } from '../AppContext'
import { ExpBar } from '../ExpBar'
import { MonsterImage } from '../MonsterImage'
import { useMonster } from '../useMonster'
import { useBgm } from '../useSound'
import { isCleared, useStageProgress } from '../useStages'

export default function MonsterScreen() {
  const { art, stages, availableGrades } = useApp()
  const { profile } = useMonster()
  const progress = useStageProgress()
  useBgm('home')

  if (!profile || !progress) return <p className="screen">よみこみちゅう…</p>

  const entry = formArt(creature(art, profile.species)!, formOf('starter', profile.exp))

  return (
    <main className="screen">
      <Link className="back" to="/">ホームへ</Link>
      <div className="monster-stage">
        <MonsterImage art={entry} facing="right" className="monster-hero" />
      </div>
      <h1>{entry.name}</h1>
      <ExpBar exp={profile.exp} />
      <h2>がくねんごとの ステージ</h2>
      <ul className="records">
        {stages
          .filter((g) => availableGrades.includes(g.grade))
          .map((g) => {
            const got = g.stages.filter((s) => isCleared(progress, s.id)).length
            return (
              <li key={g.grade}>
                <span>{`${g.grade}ねん ★ ${got}/${g.stages.length}`}</span>
                <span>{isCleared(progress, g.bossId) ? 'ボス ★' : 'ボス まだ'}</span>
              </li>
            )
          })}
      </ul>
    </main>
  )
}
