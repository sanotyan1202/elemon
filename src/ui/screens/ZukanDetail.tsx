import { Link, useParams } from 'react-router-dom'
import { baseStatsOf, creature, evolveNoteOf, formArt, type Creature } from '../../core/art'
import { evolutionLevels, formOf, levelOfExp } from '../../core/growth'
import { HABITAT_TITLE, habitatOf } from '../../core/habitat'
import { shownStats, statsAt } from '../../core/monster'
import { useApp } from '../AppContext'
import { ExpBar } from '../ExpBar'
import { MonsterImage } from '../MonsterImage'
import { useCreatures } from '../useCreatures'
import { useMonster } from '../useMonster'
import { useKanjiText } from '../KanjiText'
import { useBgm } from '../useSound'
import { companionFacing } from './CompanionSelect'
import { MET_CLASS, UNKNOWN_NAME, ZUKAN_GRADES } from './Zukan'

const dateText = (t: number) => {
  const d = new Date(t)
  return `${d.getFullYear()}{年|ねん}${d.getMonth() + 1}{月|がつ}${d.getDate()}{日|にち}`
}

/**
 * しんかの ならび。今の すがた（form、0 なら まだ なかまでない）より先は 黒い影と ？？？。
 * 2段階目からは しんかする レベル（影でも 見せる）と、見た すがたなら なにが かわったか。1つだけの子は「しんかしない」
 */
function EvolutionRow({ c, form }: { c: Creature; form: number }) {
  // その子の しんかレベル（モンスターごと）
  const levels = evolutionLevels(c)
  const note = (f: number) => evolveNoteOf(c, f)
  const t = useKanjiText()
  return (
    <section className="zukan-evo">
      <h2>{t('{進化|しんか}')}</h2>
      <ol className="evo-row">
        {c.forms.map((_, i) => {
          const seen = i + 1 <= form
          const a = formArt(c, i + 1)
          const shown = seen ? a : { ...a, name: UNKNOWN_NAME }
          const cls = ['evo-row__item', seen ? '' : 'evo-row__item--unknown', i + 1 === form ? 'evo-row__item--now' : '']
            .filter(Boolean)
            .join(' ')
          return (
            <li key={i} className={cls}>
              <span className="evo-row__art">
                {/* 向きは 上の 大きな絵に そろえる（まだ なかまでない子は 反転しない） */}
                <MonsterImage
                  art={shown}
                  facing={form > 0 ? companionFacing(c, a) : 'right'}
                  className={seen ? undefined : 'silhouette'}
                />
              </span>
              <span className="evo-row__name">{shown.name}</span>
              {i > 0 && levels[i] !== undefined && (
                <span className="evo-row__level">{t(`Lv.${levels[i]} で {進化|しんか}`)}</span>
              )}
              {/* なにが かわったか（見た すがただけ。影の すがたは ひみつ） */}
              {seen && note(i + 1) && <span className="evo-row__note">{t(note(i + 1)!)}</span>}
            </li>
          )
        })}
      </ol>
      {c.forms.length === 1 && <p className="evo-none">{t('{進化|しんか}しない')}</p>}
    </section>
  )
}

/** であえる ばしょ（きまりから 出す）。わからなければ 出さない */
function Habitat({ c }: { c: Creature }) {
  const { art, stages } = useApp()
  const place = habitatOf(art, stages, c)
  const t = useKanjiText()
  if (!place) return null
  return (
    <section className="zukan-habitat" aria-label={t(HABITAT_TITLE)}>
      <h2>{t(HABITAT_TITLE)}</h2>
      <p className="zukan-habitat__place">{t(place)}</p>
    </section>
  )
}

export default function ZukanDetail() {
  const { art } = useApp()
  const id = useParams().id ?? ''
  const data = useCreatures()
  const { profile } = useMonster()
  const t = useKanjiText()
  useBgm('home')

  if (!data || profile === undefined) return <main className="screen"><p>よみこみちゅう…</p></main>

  const c = creature(art, id)
  const isStarter = c?.kind === 'starter'
  const rec = data.records.find((r) => r.id === id)
  // ほかの子の レアモンスターも ずかんに いる（記録が なければ ほかの 会っていない子と おなじ 影）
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

  if (!rec && data.metIds.includes(id)) {
    // であった けど まだ なかまで ない: グレーの すがたと であえる ばしょ だけ（なまえ・せつめい・のうりょくは ひみつ）
    return (
      <main className="screen zukan-detail">
        {back}
        <div className="monster-stage zukan-stage">
          <MonsterImage art={{ ...formArt(c, 1), name: UNKNOWN_NAME }} facing="right" className={`monster-hero ${MET_CLASS}`} />
        </div>
        <Habitat c={c} />
      </main>
    )
  }

  if (!rec) {
    return (
      <main className="screen zukan-detail">
        {back}
        <div className="monster-stage zukan-stage">
          <MonsterImage art={{ ...formArt(c, 1), name: UNKNOWN_NAME }} facing="right" className="monster-hero silhouette" />
        </div>
        <h1>{UNKNOWN_NAME}</h1>
        <p>{t('まだ {仲間|なかま}に なって いないよ')}</p>
        <p className="zukan-desc">{UNKNOWN_NAME}</p>
        <EvolutionRow c={c} form={0} />
      </main>
    )
  }

  const form = formOf(c, rec.exp)
  const now = formArt(c, form)
  // 今の レベルの こうげき・たいりょく
  const stats = shownStats(statsAt(baseStatsOf(c), levelOfExp(rec.exp)))
  return (
    <main className="screen zukan-detail">
      {back}
      <div className="monster-stage zukan-stage">
        <MonsterImage art={now} facing={companionFacing(c, now)} className="monster-hero" />
      </div>
      {c.rare &&<p className="zukan-rare-badge">レアモンスター</p>}
      <h1>{now.name}</h1>
      <ExpBar exp={rec.exp} />
      <ul className="zukan-stats" aria-label="のうりょく">
        <li>
          <span>こうげき</span>
          <b>{stats.atk}</b>
        </li>
        <li>
          <span>{t('{体力|たいりょく}')}</span>
          <b>{stats.hp}</b>
        </li>
      </ul>
      {c.description && <p className="zukan-desc">{t(c.description)}</p>}
      <Habitat c={c} />
      {!isStarter && (
        <ul className="zukan-facts">
          <li>{t(`{仲間|なかま}に なった {数|かず}：${rec.count}`)}</li>
          <li>{t(`{初|はじ}めて {仲間|なかま}に なった {日|ひ}：${dateText(rec.firstCaughtAt)}`)}</li>
        </ul>
      )}
      <EvolutionRow c={c} form={form} />
    </main>
  )
}
