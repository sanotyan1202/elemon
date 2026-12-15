import { useCallback, useEffect, useState } from 'react'
import type { MonsterProfile } from '../storage/db'
import { useApp } from './AppContext'

/** 選んだモンスターの記録。undefined は読み込み中、null はまだ選んでいない。 */
export function useMonster(): { profile: MonsterProfile | null | undefined; reload(): void } {
  const { store } = useApp()
  const [profile, setProfile] = useState<MonsterProfile | null | undefined>(undefined)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    let cancelled = false
    store.getMonster().then(
      (p) => {
        if (!cancelled) setProfile(p)
      },
      () => {
        if (!cancelled) setProfile(null)
      },
    )
    return () => {
      cancelled = true
    }
  }, [store, tick])

  const reload = useCallback(() => setTick((t) => t + 1), [])
  return { profile, reload }
}
