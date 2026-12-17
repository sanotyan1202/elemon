import { Link } from 'react-router-dom'
import { bossOf, creature, enemiesOf, formArt, raresOf, variantsOf, type ArtManifest, type Creature } from '../../core/art'
import { formOf, levelOfExp } from '../../core/growth'
import { SPECIES } from '../../core/monster'
import type { Grade } from '../../core/types'
import { useApp } from '../AppContext'
import { useKanjiText } from '../KanjiText'
import { worldName } from '../labels'
import { MonsterImage, TintedSilhouette } from '../MonsterImage'
import { useCreatures } from '../useCreatures'
import { useMonster } from '../useMonster'
import { useBgm } from '../useSound'
import { companionFacing } from './CompanionSelect'

/** ずかんに のる学年 */
export const ZUKAN_GRADES: Grade[] = [1, 2, 3, 4, 5, 6]

export const UNKNOWN_NAME = '？？？'
export const STARTERS_TITLE = '{最初|さいしょ}の {仲間|なかま}'

/** カードの ふち: いろちがいは にじいろ、ボスは むらさき、レアは きんいろ */
const frameOf = (c: Creature) =>
  c.variantOf ? ' zukan-tile--shiny' : c.kind === 'boss' ? ' zukan-tile--boss' : c.rare ? ' zukan-tile--rare' : ''

export const RARE_TITLE = 'レア'
/** どの子を えらんでも 会える レアの 小見出し */
export const COMMON_RARE_TITLE = 'みんなの レア'
export const SHINY_LABEL = 'いろちがい'
/** であった けど まだ なかまで ない子（よみあげ用） */
export const MET_LABEL = 'であった'
/** であった子の グレーの すがた（styles.css） */
export const MET_CLASS = 'met-gray'

/**
 * ずかんの レアの ところ: さいしょに みんなの レア（starter: null。どの子でも 会える）、
 * つぎに 最初の3匹 それぞれの とくべつな レアモンスター。会えない子の レアも 影で のせる
 */
export function rareGroupsOf(m: ArtManifest): { starter: Creature | null; list: Creature[] }[] {
  const common = raresOf(m, null)
  return [
    ...(common.length > 0 ? [{ starter: null, list: common }] : []),
    ...SPECIES.flatMap((s) => {
      const starter = creature(m, s)
      const list = raresOf(m, s)
      return starter && list.length > 0 ? [{ starter, list }] : []
    }),
  ]
}

export default function Zukan() {
  const { art } = useApp()
  const data = useCreatures()
  const { profile } = useMonster()
  const t = useKanjiText()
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
  // レアは 最初の子ごとに 小見出し（ほかの子の レアは いまは 会えないので 影。いつか こうかんで）
  const rareGroups = rareGroupsOf(art)
  const all = [...groups.flatMap((g) => g.list), ...rareGroups.flatMap((g) => g.list)]
  const got = all.filter((c) => expOf.has(c.id)).length

  const met = new Set(data.metIds)
  const tile = (c: Creature) => {
    const exp = expOf.get(c.id)
    if (exp === undefined && met.has(c.id)) {
      // であった けど まだ なかまで ない: グレーの うっすらした すがた。なまえは ひみつ。えらぶと であえる ばしょ
      return (
        <li key={c.id}>
          <Link className={`zukan-tile zukan-tile--met${frameOf(c)}`} to={`/zukan/${c.id}`} aria-label={`${UNKNOWN_NAME}（${MET_LABEL}）`}>
            <span className="zukan-art">
              <MonsterImage art={{ ...formArt(c, 1), name: UNKNOWN_NAME }} facing="right" className={MET_CLASS} />
            </span>
            <span className="companion-tile__name">{UNKNOWN_NAME}</span>
          </Link>
        </li>
      )
    }
    if (exp === undefined) {
      const art1 = { ...formArt(c, 1), name: UNKNOWN_NAME }
      // いろちがいは その子の いろの 影（ボスと 見わけが つくように）。なまえは ひみつの まま
      if (c.variantOf) {
        return (
          <li key={c.id} className="zukan-tile zukan-tile--unknown zukan-tile--unknown-shiny">
            <span className="zukan-tile__sparkle" aria-hidden="true">✨</span>
            <span className="zukan-art">
              <TintedSilhouette art={art1} tint={c.tint} />
            </span>
            <span className="companion-tile__name">{UNKNOWN_NAME}</span>
            <span className="zukan-tile__shiny-label">{SHINY_LABEL}</span>
          </li>
        )
      }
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
    const now = formArt(c, formOf(c, exp))
    return (
      <li key={c.id}>
        <Link className={`zukan-tile${frameOf(c)}`} to={`/zukan/${c.id}`} aria-label={`${now.name} Lv.${level}`}>
          <span className="zukan-art">
            <MonsterImage art={now} facing={companionFacing(c, now)} />
          </span>
          <span className="companion-tile__name">{now.name}</span>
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
        <section key={g.title}>
          <h2>{t(g.title)}</h2>
          <ul className="zukan-grid">{g.list.map(tile)}</ul>
        </section>
      ))}
      {rareGroups.length > 0 && (
        <section className="zukan-rare">
          <h2>{RARE_TITLE}</h2>
          {rareGroups.map(({ starter, list }) => {
            if (!starter) {
              return (
                <div key="common" className="zukan-rare__group" data-starter="common">
                  <h3 className="zukan-sub">{COMMON_RARE_TITLE}</h3>
                  <ul className="zukan-grid">{list.map(tile)}</ul>
                </div>
              )
            }
            // その子が なかまなら 姿と 名前、まだなら 影と ？？？（さいしょの なかまと おなじ）
            const exp = expOf.get(starter.id)
            const known = exp !== undefined
            const icon = { ...formArt(starter, known ? formOf(starter, exp) : 1), name: '' }
            return (
              <div key={starter.id} className="zukan-rare__group" data-starter={starter.id}>
                <h3 className="zukan-sub">
                  <span className="zukan-sub__icon">
                    <MonsterImage art={icon} facing="right" className={known ? undefined : 'silhouette'} />
                  </span>
                  {t(`${known ? starter.name : UNKNOWN_NAME}の ${RARE_TITLE}`)}
                </h3>
                <ul className="zukan-grid">{list.map(tile)}</ul>
              </div>
            )
          })}
        </section>
      )}
    </main>
  )
}
