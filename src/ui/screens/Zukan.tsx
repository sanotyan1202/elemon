import { Link } from 'react-router-dom'
import { bossOf, creature, enemiesOf, formArt, variantsOf, zukanCreaturesFor, type ArtManifest, type Creature } from '../../core/art'
import { formOf, levelOfExp } from '../../core/growth'
import { SPECIES, type Species } from '../../core/monster'
import type { Grade } from '../../core/types'
import { useApp } from '../AppContext'
import { worldName } from '../labels'
import { MonsterImage } from '../MonsterImage'
import { useCreatures } from '../useCreatures'
import { useMonster } from '../useMonster'
import { useBgm } from '../useSound'
import { companionFacing } from './CompanionSelect'

/** ずかんに のる学年 */
export const ZUKAN_GRADES: Grade[] = [1, 2, 3, 4, 5, 6]

export const UNKNOWN_NAME = '？？？'
export const STARTERS_TITLE = 'さいしょの なかま'

/** カードの ふち: いろちがいは にじいろ、ボスは むらさき、レアは きんいろ */
const frameOf = (c: Creature) =>
  c.variantOf ? ' zukan-tile--shiny' : c.kind === 'boss' ? ' zukan-tile--boss' : c.exclusiveTo ? ' zukan-tile--rare' : ''

/**
 * ずかんの レアの ところ: 最初に えらんだ子の レアモンスター（会うまで 影）と、
 * ほかの子の レアで 記録が あるもの（こうかん など）。
 */
export function rareCreaturesFor(m: ArtManifest, starter: Species | null, owned: ReadonlySet<string>): Creature[] {
  const own = starter ? zukanCreaturesFor(m, starter).filter((c) => c.exclusiveTo) : []
  const others = m.creatures.filter((c) => c.exclusiveTo && c.exclusiveTo !== starter && owned.has(c.id))
  return [...own, ...others]
}

export default function Zukan() {
  const { art } = useApp()
  const data = useCreatures()
  const { profile } = useMonster()
  useBgm('home')

  if (!data || profile === undefined) return <main className="screen"><p>よみこみちゅう…</p></main>

  const expOf = new Map(data.records.map((r) => [r.id, r.exp]))
  // さいしょの なかま（3匹）: 自分の子は 姿と 名前、ほかの子は 記録が なければ 影（あとで こうかんで）
  const starters = SPECIES.map((s) => creature(art, s)).filter((c): c is Creature => !!c)
  const groups: { title: string; list: Creature[] }[] = [
    { title: STARTERS_TITLE, list: starters },
    ...ZUKAN_GRADES.map((grade) => {
      const boss = bossOf(art, grade)
      return { title: worldName(grade), list: [...enemiesOf(art, grade), ...(boss ? [boss, ...variantsOf(art, boss.id)] : [])] }
    }),
  ]
  const rare = rareCreaturesFor(art, profile?.species ?? null, new Set(expOf.keys()))
  if (rare.length > 0) groups.push({ title: 'レア', list: rare })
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
        <section key={g.title} className={g.title === 'レア' ? 'zukan-rare' : undefined}>
          <h2>{g.title}</h2>
          <ul className="zukan-grid">{g.list.map(tile)}</ul>
        </section>
      ))}
    </main>
  )
}
