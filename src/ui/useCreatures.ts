import { useEffect, useState } from 'react'
import type { CreatureRecord } from '../storage/db'
import { useApp } from './AppContext'

export interface CreatureData {
  records: CreatureRecord[]
  /** いま連れている子の id（まだ決めていなければ null） */
  companionId: string | null
  /** バトルで であった子の id（なかまに した子は ふくまない。ずかんで グレーの すがた） */
  metIds: string[]
}

/** 捕まえた子の記録と、いま連れている子。undefined は読み込み中。読めなければ空として扱う */
export function useCreatures(): CreatureData | undefined {
  const { store } = useApp()
  const [data, setData] = useState<CreatureData | undefined>(undefined)

  useEffect(() => {
    let cancelled = false
    // であった 記録が 読めなくても、なかまの 記録は 見せる
    const met = store.allMet().then(
      (list) => list.map((m) => m.id),
      (e) => {
        console.warn('failed to load the met creatures', e)
        return [] as string[]
      },
    )
    Promise.all([store.allCreatures(), store.getCompanion(), met]).then(
      ([records, companionId, metIds]) => {
        if (!cancelled) setData({ records, companionId, metIds })
      },
      (e) => {
        console.warn('failed to load the creatures', e)
        if (!cancelled) setData({ records: [], companionId: null, metIds: [] })
      },
    )
    return () => {
      cancelled = true
    }
  }, [store])

  return data
}
