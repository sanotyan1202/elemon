import { useEffect, useState } from 'react'
import type { CreatureRecord } from '../storage/db'
import { useApp } from './AppContext'

export interface CreatureData {
  records: CreatureRecord[]
  /** いま連れている子の id（まだ決めていなければ null） */
  companionId: string | null
}

/** 捕まえた子の記録と、いま連れている子。undefined は読み込み中。読めなければ空として扱う */
export function useCreatures(): CreatureData | undefined {
  const { store } = useApp()
  const [data, setData] = useState<CreatureData | undefined>(undefined)

  useEffect(() => {
    let cancelled = false
    Promise.all([store.allCreatures(), store.getCompanion()]).then(
      ([records, companionId]) => {
        if (!cancelled) setData({ records, companionId })
      },
      (e) => {
        console.warn('failed to load the creatures', e)
        if (!cancelled) setData({ records: [], companionId: null })
      },
    )
    return () => {
      cancelled = true
    }
  }, [store])

  return data
}
