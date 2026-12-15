import { Link, useParams } from 'react-router-dom'
import { creature, formArt } from '../../core/art'
import { formOf } from '../../core/growth'
import { useApp } from '../AppContext'
import { ExpBar } from '../ExpBar'
import { MonsterImage } from '../MonsterImage'
import { useCreatures } from '../useCreatures'
import { useBgm } from '../useSound'
import { companionFacing } from './CompanionSelect'
import { UNKNOWN_NAME, ZUKAN_GRADES } from './Zukan'

const dateText = (t: number) => {
  const d = new Date(t)
  return `${d.getFullYear()}ねん${d.getMonth() + 1}がつ${d.getDate()}にち`
}

export default function ZukanDetail() {
  const { art } = useApp()
  const id = useParams().id ?? ''
  const data = useCreatures()
  useBgm('home')

  if (!data) return <main className="screen"><p>よみこみちゅう…</p></main>

  const c = creature(art, id)
  const isStarter = c?.kind === 'starter'
  // さいしょの子は モンスター画面から くる。もどるのも そこ
  const back = isStarter
    ? <Link className="back" to="/monster">モンスターへ</Link>
    : <Link className="back" to="/zukan">ずかんへ</Link>
  if (!c || (!isStarter && !(c.grade && (ZUKAN_GRADES as number[]).includes(c.grade)))) {
    return (
      <main className="screen">
        {back}
        <p>この子は ずかんに いないよ</p>
      </main>
    )
  }

  const rec = data.records.find((r) => r.id === id)
  if (!rec) {
    return (
      <main className="screen zukan-detail">
        {back}
        <div className="monster-stage zukan-stage">
          <MonsterImage art={{ ...formArt(c, 1), name: UNKNOWN_NAME }} facing="right" className="monster-hero silhouette" />
        </div>
        <h1>{UNKNOWN_NAME}</h1>
        <p>まだ つかまえて いないよ</p>
      </main>
    )
  }

  const now = formArt(c, formOf(c.forms.length, rec.exp))
  return (
    <main className="screen zukan-detail">
      {back}
      <div className="monster-stage zukan-stage">
        <MonsterImage art={now} facing={companionFacing(c, now)} className="monster-hero" />
      </div>
      <h1>{c.name}</h1>
      <ExpBar exp={rec.exp} formCount={c.forms.length} />
      {!isStarter && (
        <ul className="zukan-facts">
          <li>{`つかまえた かず：${rec.count}`}</li>
          <li>{`はじめて つかまえた ひ：${dateText(rec.firstCaughtAt)}`}</li>
        </ul>
      )}
    </main>
  )
}
