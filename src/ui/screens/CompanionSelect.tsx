import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { creature, formArt, type ArtEntry, type ArtManifest, type Creature } from '../../core/art'
import { formOf, levelOfExp } from '../../core/growth'
import type { Store } from '../../storage/db'
import { useApp } from '../AppContext'
import { useKanjiText } from '../KanjiText'
import { MonsterImage } from '../MonsterImage'

/** テストに連れていく子（種類と、テストを始めたときの経験値） */
export interface Companion {
  creature: Creature
  exp: number
}

/** 今のすがたの絵 */
export const companionArt = (c: Companion, exp = c.exp): ArtEntry => formArt(c.creature, formOf(c.creature, exp))

/**
 * 敵・ボスの絵は左向きに描いてあるので、連れていくときは反転して右を向かせる。
 * 仮の絵（art/placeholder/）は文字が入っているので、反転すると鏡文字になる。反転しない。
 */
export const companionFacing = (c: Creature, art: ArtEntry): 'right' | 'left' =>
  c.kind === 'starter' || art.src.startsWith('art/placeholder/') ? 'right' : 'left'

/** 最初の1匹が先頭、あとは学年・id の順 */
const order = (a: Companion, b: Companion) =>
  Number(b.creature.kind === 'starter') - Number(a.creature.kind === 'starter') ||
  (a.creature.grade ?? 0) - (b.creature.grade ?? 0) ||
  (a.creature.id < b.creature.id ? -1 : a.creature.id > b.creature.id ? 1 : 0)

interface Choices {
  list: Companion[]
  selected: string
}

/** 選べる子（対応表にない id の記録は出さないだけで、消さない）と、最初に選んでおく子 */
async function loadChoices(store: Store, art: ArtManifest): Promise<Choices | null> {
  let records: { id: string; exp: number }[]
  let last: string | null = null
  try {
    ;[records, last] = await Promise.all([store.allCreatures(), store.getCompanion()])
  } catch (e) {
    // 読めなければ最初の1匹だけで始められるようにする
    console.warn('failed to load the creatures', e)
    const m = await store.getMonster()
    records = m ? [{ id: m.species, exp: m.exp }] : []
  }
  const list = records
    .flatMap((r) => {
      const c = creature(art, r.id)
      return c ? [{ creature: c, exp: r.exp }] : []
    })
    .sort(order)
  if (list.length === 0) return null
  const selected = list.some((c) => c.creature.id === last) ? last! : list[0].creature.id
  return { list, selected }
}

interface Props {
  back: { to: string; label: string }
  onStart(c: Companion): void
}

/** だれを つれていく？ 前回の子が選ばれていて、押すだけで始められる */
export function CompanionSelect({ back, onStart }: Props) {
  const { store, art } = useApp()
  const [choices, setChoices] = useState<Choices | null | 'failed'>(null)
  const t = useKanjiText()

  useEffect(() => {
    let cancelled = false
    loadChoices(store, art).then(
      (c) => {
        if (!cancelled) setChoices(c ?? 'failed')
      },
      (e) => {
        console.warn('failed to load the companions', e)
        if (!cancelled) setChoices('failed')
      },
    )
    return () => {
      cancelled = true
    }
  }, [store, art])

  if (choices === null) return <main className="screen"><p>よみこみちゅう…</p></main>
  if (choices === 'failed') {
    return (
      <main className="screen">
        <Link className="back" to={back.to}>{back.label}</Link>
        <p className="notice">よみこめなかったよ</p>
      </main>
    )
  }

  const { list, selected } = choices
  const start = () => {
    const chosen = list.find((c) => c.creature.id === selected) ?? list[0]
    store.setCompanion(chosen.creature.id).catch((e) => console.warn('failed to save the companion', e))
    onStart(chosen)
  }

  return (
    <main className="screen companion-select">
      <Link className="back" to={back.to}>{back.label}</Link>
      <h1>{t('だれを {連|つ}れて{行|い}く？')}</h1>
      <div className="companion-grid">
        {list.map((c) => {
          const level = levelOfExp(c.exp)
          const on = c.creature.id === selected
          return (
            <button
              key={c.creature.id}
              type="button"
              className={on ? 'companion-tile companion-tile--on' : 'companion-tile'}
              aria-pressed={on}
              aria-label={`${c.creature.name} Lv.${level}`}
              onClick={() => setChoices({ list, selected: c.creature.id })}
            >
              <MonsterImage art={companionArt(c)} facing={companionFacing(c.creature, companionArt(c))} />
              <span className="companion-tile__name">{c.creature.name}</span>
              <span className="companion-tile__level">Lv.{level}</span>
            </button>
          )
        })}
      </div>
      <div className="companion-go">
        <button type="button" className="btn primary" onClick={start}>
          {t('これで {行|い}く！')}
        </button>
      </div>
    </main>
  )
}
