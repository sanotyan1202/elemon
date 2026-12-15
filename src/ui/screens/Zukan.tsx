import { Link } from 'react-router-dom'
import { bossOf, enemiesOf, formArt, variantsOf, type Creature } from '../../core/art'
import { formOf, levelOfExp } from '../../core/growth'
import type { Grade } from '../../core/types'
import { useApp } from '../AppContext'
import { MonsterImage } from '../MonsterImage'
import { useCreatures } from '../useCreatures'
import { useBgm } from '../useSound'
import { companionFacing } from './CompanionSelect'

/** ずかんに のる学年 */
export const ZUKAN_GRADES: Grade[] = [1, 2, 3, 4]

export const UNKNOWN_NAME = '？？？'

/** カードの ふち: いろちがいは にじいろ、ボスは むらさき */
const frameOf = (c: Creature) => (c.variantOf ? ' zukan-tile--shiny' : c.kind === 'boss' ? ' zukan-tile--boss' : '')

export default function Zukan() {
  const { art } = useApp()
  const data = useCreatures()
  useBgm('home')

  if (!data) return <main className="screen"><p>よみこみちゅう…</p></main>

  const expOf = new Map(data.records.map((r) => [r.id, r.exp]))
  const groups = ZUKAN_GRADES.map((grade) => {
    const boss = bossOf(art, grade)
    return { grade, list: [...enemiesOf(art, grade), ...(boss ? [boss, ...variantsOf(art, boss.id)] : [])] }
  })
  const all = groups.flatMap((g) => g.list)
  const got = all.filter((c) => expOf.has(c.id)).length

  const tile = (c: Creature) => {
    const exp = expOf.get(c.id)
    if (exp === undefined) {
      const art1 = { ...formArt(c, 1), name: UNKNOWN_NAME }
      return (
        <li key={c.id} className="zukan-tile zukan-tile--unknown">
          <span className="zukan-art">
            <MonsterImage art={art1} facing="right" className="silhouette" />
          </span>
          <span className="companion-tile__name">{UNKNOWN_NAME}</span>
        </li>
      )
    }
    const level = levelOfExp(exp)
    const now = formArt(c, formOf(c.forms.length, exp))
    return (
      <li key={c.id}>
        <Link className={`zukan-tile${frameOf(c)}`} to={`/zukan/${c.id}`} aria-label={`${c.name} Lv.${level}`}>
          <span className="zukan-art">
            <MonsterImage art={now} facing={companionFacing(c, now)} />
          </span>
          <span className="companion-tile__name">{c.name}</span>
          <span className="companion-tile__level">Lv.{level}</span>
        </Link>
      </li>
    )
  }

  return (
    <main className="screen zukan">
      <Link className="back" to="/">ホームへ</Link>
      <h1>ずかん</h1>
      <p className="zukan-count">{`ずかん ${got} / ${all.length}`}</p>
      {groups.map((g) => (
        <section key={g.grade}>
          <h2>{`${g.grade}ねん`}</h2>
          <ul className="zukan-grid">{g.list.map(tile)}</ul>
        </section>
      ))}
    </main>
  )
}
