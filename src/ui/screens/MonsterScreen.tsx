import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { monsterArt } from '../../core/art'
import { learnedChars, levelOf, STAGE_THRESHOLDS, stageOf } from '../../core/monster'
import { useApp } from '../AppContext'
import { MonsterImage } from '../MonsterImage'
import { useMonster } from '../useMonster'
import { useBgm } from '../useSound'

const MAX_LEVEL = 103

export default function MonsterScreen() {
  const { store, art, gradeMap, availableGrades } = useApp()
  const { profile } = useMonster()
  useBgm('home')
  const [learned, setLearned] = useState<Set<string> | null>(null)

  useEffect(() => {
    let cancelled = false
    store.allStats().then(
      (stats) => {
        if (!cancelled) setLearned(learnedChars(stats))
      },
      () => {
        if (!cancelled) setLearned(new Set())
      },
    )
    return () => {
      cancelled = true
    }
  }, [store])

  if (!profile || !learned) return <p className="screen">よみこみちゅう…</p>

  const { species, maxLearned } = profile
  const entry = monsterArt(art, species, maxLearned)
  const level = levelOf(maxLearned)
  const stage = stageOf(maxLearned)

  const totals: Record<number, number> = {}
  for (const g of Object.values(gradeMap)) totals[g] = (totals[g] ?? 0) + 1
  const got: Record<number, number> = {}
  for (const c of learned) {
    const g = gradeMap[c]
    if (g) got[g] = (got[g] ?? 0) + 1
  }

  return (
    <main className="screen">
      <Link className="back" to="/">ホームへ</Link>
      <div className="monster-stage">
        <MonsterImage art={entry} facing="right" className="monster-hero" />
      </div>
      <h1>{entry.name}</h1>
      <p className="monster-level">Lv.{level}</p>
      <p>おぼえた かんじ {maxLearned}じ</p>
      <ul className="monster-next">
        <li>{level >= MAX_LEVEL ? 'いちばん うえの レベル' : `つぎの レベルまで あと ${10 - (maxLearned % 10)}じ`}</li>
        <li>{stage === 5 ? 'さいごの すがた' : `つぎの すがたまで あと ${STAGE_THRESHOLDS[stage] - maxLearned}じ`}</li>
      </ul>
      <h2>がくねんごとの おぼえた かんじ</h2>
      <ul className="records">
        {availableGrades.map((g) => (
          <li key={g}>{`${g}ねん ${got[g] ?? 0}/${totals[g] ?? 0} じ`}</li>
        ))}
      </ul>
    </main>
  )
}
