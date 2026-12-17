import { Link } from 'react-router-dom'
import { creature, formArt, type Creature } from '../../core/art'
import { formOf, levelOfExp } from '../../core/growth'
import { useApp } from '../AppContext'
import { useKanjiText } from '../KanjiText'
import { worldName } from '../labels'
import { MonsterImage } from '../MonsterImage'
import { useCreatures } from '../useCreatures'
import { useBgm } from '../useSound'
import { isCleared, useStageProgress } from '../useStages'
import { companionFacing } from './CompanionSelect'

/** 最初の1匹が先頭、あとは学年・id の順 */
const order = (a: Creature, b: Creature) =>
  Number(b.kind === 'starter') - Number(a.kind === 'starter') ||
  (a.grade ?? 0) - (b.grade ?? 0) ||
  (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

export default function MonsterScreen() {
  const { art, stages, availableGrades } = useApp()
  const data = useCreatures()
  const progress = useStageProgress()
  const t = useKanjiText()
  useBgm('home')

  if (!data || !progress) return <p className="screen">よみこみちゅう…</p>

  // 対応表にない id の記録は出さない
  const list = data.records
    .flatMap((r) => {
      const c = creature(art, r.id)
      return c ? [{ c, exp: r.exp }] : []
    })
    .sort((a, b) => order(a.c, b.c))

  return (
    <main className="screen monster-screen">
      <Link className="back" to="/">ホームへ</Link>
      <h1>モンスター</h1>
      <ul className="zukan-grid">
        {list.map(({ c, exp }) => {
          const now = formArt(c, formOf(c, exp))
          const level = levelOfExp(exp)
          return (
            <li key={c.id}>
              <Link className="zukan-tile" to={`/zukan/${c.id}`} aria-label={`${now.name} Lv.${level}`}>
                <span className="zukan-art">
                  <MonsterImage art={now} facing={companionFacing(c, now)} />
                </span>
                <span className="companion-tile__name">{now.name}</span>
                <span className="companion-tile__level">Lv.{level}</span>
              </Link>
            </li>
          )
        })}
      </ul>
      <h2>ワールドごとの ステージ</h2>
      <ul className="records">
        {stages
          .filter((g) => availableGrades.includes(g.grade))
          .map((g) => {
            const got = g.stages.filter((s) => isCleared(progress, s.id)).length
            return (
              <li key={g.grade}>
                <span className="records__world">{t(worldName(g.grade))}</span>
                <span className="records__stars">{`★ ${got}/${g.stages.length}`}</span>
                <span className="records__boss">{isCleared(progress, g.bossId) ? 'ボス ★' : 'ボス まだ'}</span>
              </li>
            )
          })}
      </ul>
    </main>
  )
}
