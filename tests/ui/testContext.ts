import { screen, waitFor } from '@testing-library/react'
import { expect } from 'vitest'
import { silentSound } from '../../src/audio/sound'
import { parseArtManifest, type ArtManifest } from '../../src/core/art'
import { seededRng } from '../../src/core/random'
import type { GradeStages } from '../../src/core/stages'
import { parseStrokeSet } from '../../src/core/strokes'
import type { AppContextValue } from '../../src/ui/AppContext'
import { openStore, type Store } from '../../src/storage/db'
import type { Species } from '../../src/core/monster'
import strokesJson from '../fixtures/strokes-1to10.json'
import { grade1Fixture } from '../fixtures'

export const strokeFixture = parseStrokeSet(strokesJson)

/** 1年の2ステージ（一〜五、六〜十）とボス */
export const stagesFixture: GradeStages[] = [
  {
    grade: 1,
    bossId: 'g1-boss',
    stages: [
      { id: 'g1-01', grade: 1, index: 0, chars: ['一', '二', '三', '四', '五'] },
      { id: 'g1-02', grade: 1, index: 1, chars: ['六', '七', '八', '九', '十'] },
    ],
  },
]

const starter = (sp: string) => ({
  id: sp,
  name: sp,
  kind: 'starter',
  forms: [1, 2, 3].map((n) => `monsters/${sp}-${n}.svg`),
})

export const artFixture: ArtManifest = parseArtManifest({
  creatures: [
    starter('seiryu'),
    starter('byakko'),
    starter('suzaku'),
    { id: 'g1-01', name: 'enemy1', kind: 'enemy', grade: 1, forms: ['enemies/g1-01.svg', 'enemies/g1-01-2.svg', 'enemies/g1-01-3.svg'] },
  ],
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
    stages: stagesFixture,
    rng: seededRng(1),
    art: artFixture,
    sound: silentSound,
    ...overrides,
  }
}

/** モンスターを選び終えた store（App のルートで /choose に飛ばされないように）。 */
export async function withMonster(store: Store, species: Species = 'seiryu'): Promise<Store> {
  await store.chooseMonster(species, 1)
  return store
}

/** ステージの練習をクリアしておく（テストは練習クリアのあとでないと始まらない） */
export async function clearPractice(store: Store, ids: string[] = ['g1-01', 'g1-02']): Promise<Store> {
  for (const id of ids) await store.recordPractice(id, 5)
  return store
}

/** ステージを クリアずみにする（よみ・かき 100てん）。つぎの ステージが ひらく */
export async function clearStages(store: Store, ...ids: string[]): Promise<Store> {
  for (const id of ids) {
    await store.recordStageTest(id, 'read', 100, 1)
    await store.recordStageTest(id, 'write', 100, 2)
  }
  return store
}

/** モンスターの読み込み（よみこみちゅう…）が終わるまで待つ。 */
export const settled = () =>
  waitFor(() => expect(screen.queryByText('よみこみちゅう…')).not.toBeInTheDocument())

/** テストの前の「だれを つれていく？」で、選ばれている子のまま始める */
export async function goWithCompanion(user: { click(el: Element): Promise<void> }) {
  await user.click(await screen.findByRole('button', { name: 'これで いく！' }))
}

export const makeStoreWithMonster =async (species: Species = 'seiryu'): Promise<Store> =>
  withMonster(await openStore('test-monster-' + Math.random()), species)
