import { createContext, useContext } from 'react'
import type { SoundEngine } from '../audio/sound'
import type { ArtManifest } from '../core/art'
import type { Rng } from '../core/random'
import type { StrokeSet } from '../core/strokes'
import type { Grade, GradeData, GradeMap } from '../core/types'
import type { Store } from '../storage/db'

export interface AppContextValue {
  store: Store
  loadGrade: (g: Grade) => Promise<GradeData>
  loadStrokes: (g: Grade) => Promise<StrokeSet>
  gradeMap: GradeMap
  /** データが入っている学年（public/data/grades.json）。 */
  availableGrades: Grade[]
  rng: Rng
  /** 絵の対応表（public/art/art-manifest.json）。 */
  art: ArtManifest
  /** BGM と効果音 */
  sound: SoundEngine
}

export const AppContext = createContext<AppContextValue | null>(null)

export function useApp(): AppContextValue {
  const v = useContext(AppContext)
  if (!v) throw new Error('AppContext is not provided')
  return v
}
