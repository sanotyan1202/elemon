import { useEffect, useState } from 'react'
import type { StrokeSet } from '../core/strokes'
import type { Grade } from '../core/types'
import { useApp } from './AppContext'

export interface StrokesState {
  /** null while loading or after a failure. */
  strokes: StrokeSet | null
  failed: boolean
  loading: boolean
}

/** Loads the stroke data for a grade (ignores stale results after grade changes or unmount). */
export function useStrokes(grade: Grade): StrokesState {
  const { loadStrokes } = useApp()
  const [res, setRes] = useState<{ grade: Grade; strokes: StrokeSet | null; failed: boolean } | null>(null)

  useEffect(() => {
    let cancelled = false
    loadStrokes(grade).then(
      (strokes) => {
        if (!cancelled) setRes({ grade, strokes, failed: false })
      },
      () => {
        if (!cancelled) setRes({ grade, strokes: null, failed: true })
      },
    )
    return () => {
      cancelled = true
    }
  }, [grade, loadStrokes])

  if (!res || res.grade !== grade) return { strokes: null, failed: false, loading: true }
  return { strokes: res.strokes, failed: res.failed || !res.strokes, loading: false }
}
