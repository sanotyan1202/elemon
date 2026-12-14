import { seededRng } from '../../src/core/random'
import { parseStrokeSet } from '../../src/core/strokes'
import type { AppContextValue } from '../../src/ui/AppContext'
import type { Store } from '../../src/storage/db'
import strokesJson from '../fixtures/strokes-1to10.json'
import { grade1Fixture } from '../fixtures'

export const strokeFixture = parseStrokeSet(strokesJson)

/** テスト用の AppContext。store 以外は既定値で、overrides で上書きできる。 */
export function makeTestContext(store: Store, overrides: Partial<AppContextValue> = {}): AppContextValue {
  return {
    store,
    loadGrade: async () => grade1Fixture,
    loadStrokes: async () => strokeFixture,
    gradeMap: {},
    availableGrades: [1, 2, 3, 4, 5, 6],
    rng: seededRng(1),
    ...overrides,
  }
}
