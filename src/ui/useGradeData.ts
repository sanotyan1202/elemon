import { useEffect, useState } from 'react'
import type { Grade, GradeData } from '../core/types'
import { useApp } from './AppContext'

/** 学年データを読み込む。学年が変わったら読み直し、古い結果は捨てる。 */
export function useGradeData(grade: Grade): { data: GradeData | null; failed: boolean } {
  const { loadGrade } = useApp()
  const [state, setState] = useState<{ grade: Grade; data: GradeData | null; failed: boolean } | null>(null)

  useEffect(() => {
    let cancelled = false
    loadGrade(grade).then(
      (data) => {
        if (!cancelled) setState({ grade, data, failed: false })
      },
      () => {
        if (!cancelled) setState({ grade, data: null, failed: true })
      },
    )
    return () => {
      cancelled = true
    }
  }, [grade, loadGrade])

  if (!state || state.grade !== grade) return { data: null, failed: false }
  return { data: state.data, failed: state.failed }
}
