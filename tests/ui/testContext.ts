import { screen, waitFor } from '@testing-library/react'
import { expect } from 'vitest'
import { silentSound } from '../../src/audio/sound'
import { parseArtManifest, type ArtManifest } from '../../src/core/art'
import { seededRng } from '../../src/core/random'
import { parseStrokeSet } from '../../src/core/strokes'
import type { AppContextValue } from '../../src/ui/AppContext'
import { openStore, type Store } from '../../src/storage/db'
import type { Species } from '../../src/core/monster'
import strokesJson from '../fixtures/strokes-1to10.json'
import { grade1Fixture } from '../fixtures'

export const strokeFixture = parseStrokeSet(strokesJson)

const stages = (sp: string) => [1, 2, 3, 4, 5].map((n) => ({ file: `monsters/${sp}-${n}.svg`, name: `${sp}${n}` }))

export const artFixture: ArtManifest = parseArtManifest({
  monsters: { seiryu: stages('seiryu'), byakko: stages('byakko'), suzaku: stages('suzaku') },
  enemies: { '1': [{ file: 'enemies/g1-01.svg', name: 'enemy1' }] },
  fallbackEnemy: { file: 'fallback-enemy.svg', name: 'fallback' },
})

/** テスト用の AppContext。store 以外は既定値で、overrides で上書きできる。 */
export function makeTestContext(store: Store, overrides: Partial<AppContextValue> = {}): AppContextValue {
  return {
    store,
    loadGrade: async () => grade1Fixture,
    loadStrokes: async () => strokeFixture,
    gradeMap: {},
    availableGrades: [1, 2, 3, 4, 5, 6],
    rng: seededRng(1),
    art: artFixture,
    sound: silentSound,
    ...overrides,
  }
}

/** モンスターを選び終えた store（App のルートで /choose に飛ばされないように）。 */
export async function withMonster(store: Store, species: Species = 'seiryu', maxLearned = 0): Promise<Store> {
  await store.chooseMonster(species, maxLearned, 1)
  return store
}

/** モンスターの読み込み（よみこみちゅう…）が終わるまで待つ。 */
export const settled = () =>
  waitFor(() => expect(screen.queryByText('よみこみちゅう…')).not.toBeInTheDocument())

export const makeStoreWithMonster = async (species: Species = 'seiryu', maxLearned = 0): Promise<Store> =>
  withMonster(await openStore('test-monster-' + Math.random()), species, maxLearned)
