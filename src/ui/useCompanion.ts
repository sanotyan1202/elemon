import { creature, formArt, type ArtEntry, type Creature } from '../core/art'
import { formOf } from '../core/growth'
import { useApp } from './AppContext'
import { useCreatures } from './useCreatures'
import { useMonster } from './useMonster'

export interface CompanionView {
  creature: Creature
  /** 今のすがたの絵 */
  entry: ArtEntry
  exp: number
}

/**
 * いま連れている子と 今のすがた。読み込み中・いないときは null。
 * 決めていない・対応表にいない・読めないときは 最初の1匹。
 */
export function useCompanion(): CompanionView | null {
  const { art } = useApp()
  const { profile } = useMonster()
  const data = useCreatures()
  if (!data) return null
  const rec = data.records.find((r) => r.id === data.companionId)
  const picked = rec ? creature(art, rec.id) : null
  const c = picked ?? (profile ? creature(art, profile.species) : null)
  if (!c) return null
  const exp = picked && rec ? rec.exp : (profile?.exp ?? 0)
  return { creature: c, entry: formArt(c, formOf(c.forms.length, exp)), exp }
}
