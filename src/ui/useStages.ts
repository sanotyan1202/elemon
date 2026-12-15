import { useEffect, useState } from 'react'
import type { StageProgress } from '../storage/db'
import { useApp } from './AppContext'

/** ステージの記録（id → 記録）。null は読み込み中。記録がないステージは入っていない。 */
export function useStageProgress(): Map<string, StageProgress> | null {
  const { store } = useApp()
  const [progress, setProgress] = useState<Map<string, StageProgress> | null>(null)

  useEffect(() => {
    let cancelled = false
    store.allStageProgress().then(
      (list) => {
        if (!cancelled) setProgress(new Map(list.map((p) => [p.id, p])))
      },
      () => {
        if (!cancelled) setProgress(new Map())
      },
    )
    return () => {
      cancelled = true
    }
  }, [store])

  return progress
}

export const isCleared = (progress: Map<string, StageProgress>, id: string): boolean =>
  progress.get(id)?.clearedAt != null

/** クリアずみの id（ステージ・ボス） */
export const clearedSet = (progress: Map<string, StageProgress>): Set<string> =>
  new Set([...progress.values()].filter((p) => p.clearedAt != null).map((p) => p.id))
