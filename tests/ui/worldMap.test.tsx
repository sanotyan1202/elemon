import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test } from 'vitest'
import App from '../../src/App'
import type { GradeStages } from '../../src/core/stages'
import type { Grade } from '../../src/core/types'
import { openStore, type Store } from '../../src/storage/db'
import { layoutArea } from '../../src/ui/mapLayout'
import { artFixture, makeTestContext, stagesFixture, withMonster } from './testContext'

beforeEach(() => {
  window.location.hash = '#/stages'
})

/** 1年（2ステージ）と 2年（3ステージ） */
const twoGrades: GradeStages[] = [
  ...stagesFixture,
  {
    grade: 2,
    bossId: 'g2-boss',
    stages: ['g2-01', 'g2-02', 'g2-03'].map((id, index) => ({ id, grade: 2, index, chars: ['一'] })),
  },
]

const newStore = async (): Promise<Store> => withMonster(await openStore('test-map-' + Math.random()))

const clear = async (store: Store, ...ids: string[]) => {
  for (const id of ids) {
    await store.recordStageTest(id, 'read', 100, 1)
    await store.recordStageTest(id, 'write', 100, 2)
  }
}

const open = (store: Store, availableGrades: Grade[] = [1, 2]) =>
  render(<App context={makeTestContext(store, { availableGrades, stages: twoGrades })} />)

const area = async (grade: number) => screen.findByRole('region', { name: new RegExp(`^${grade}ねんせい`) })

test('each playable grade is an area with one node per stage plus the boss', async () => {
  const store = await newStore()
  open(store)
  const g1 = await area(1)
  expect(within(g1).getAllByRole('link')).toHaveLength(3)
  expect(within(await area(2)).getAllByRole('link')).toHaveLength(4)
  expect(within(g1).getByRole('link', { name: /^ステージ 2/ })).toHaveAttribute('href', '#/stages/g1-02')
  expect(within(g1).getByRole('link', { name: /^ボス/ })).toHaveAttribute('href', '#/stages/g1-boss')
})

test('the area banner shows the grade and the area name from the art manifest', async () => {
  const store = await newStore()
  const art = { ...artFixture, areas: { 1: { name: 'はじまりの そうげん', mapBg: 'art/bg/map-1.webp', battleBg: 'art/bg/battle-1.webp' } } }
  render(<App context={makeTestContext(store, { availableGrades: [1], art })} />)
  expect(await screen.findByRole('heading', { name: '1ねんせい はじまりの そうげん' })).toBeInTheDocument()
  expect((await area(1)).querySelector('img.map-area__bg')).toHaveAttribute('loading', 'lazy')
})

test('cleared stages show a star', async () => {
  const store = await newStore()
  await clear(store, 'g1-01')
  open(store)
  const done = await screen.findByRole('link', { name: /^ステージ 1 クリア/ })
  expect(done).toHaveTextContent('★')
  expect(within(await area(1)).getByRole('link', { name: /^ステージ 2/ })).not.toHaveTextContent('★')
})

test('the boss is locked until every stage of the grade is cleared', async () => {
  const store = await newStore()
  await clear(store, 'g1-01')
  open(store)
  const g1 = await area(1)
  expect(within(g1).getByRole('link', { name: /^ボス ロック/ })).toBeInTheDocument()
  expect(within(g1).getByText('ボス（あと 1こ）')).toBeInTheDocument()
})

test('the boss opens once every stage is cleared', async () => {
  const store = await newStore()
  await clear(store, 'g1-01', 'g1-02')
  open(store)
  const boss = within(await area(1)).getByRole('link', { name: /^ボス/ })
  await waitFor(() => expect(boss.getAttribute('aria-label')).not.toMatch(/ロック/))
  expect(boss).toHaveAttribute('href', '#/stages/g1-boss')
})

test('the companion stands on the first stage not cleared yet (across grades)', async () => {
  const store = await newStore()
  await clear(store, 'g1-01', 'g1-02', 'g1-boss', 'g2-01')
  open(store)
  const here = await screen.findByRole('link', { name: /いま ここ/ })
  expect(here).toHaveAttribute('href', '#/stages/g2-02')
  const spot = here.closest('.map-spot')!
  await waitFor(() => expect(spot.querySelector('.map-companion img')).toHaveAttribute('src', 'art/monsters/seiryu-1.svg'))
  expect(document.querySelectorAll('.map-companion')).toHaveLength(1)
})

test('the companion waits at the boss when only the boss is left', async () => {
  const store = await newStore()
  await clear(store, 'g1-01', 'g1-02')
  open(store)
  expect(await screen.findByRole('link', { name: /いま ここ/ })).toHaveAttribute('href', '#/stages/g1-boss')
})

test('grades without data are fogged with no nodes', async () => {
  const store = await newStore()
  // 2年は データはあるが まだ あそべない
  open(store, [1])
  for (const g of [2, 3, 6]) {
    const a = await area(g)
    expect(within(a).getByText('じゅんびちゅう')).toBeInTheDocument()
    expect(within(a).queryAllByRole('link')).toHaveLength(0)
  }
  expect(within(await area(1)).queryByText('じゅんびちゅう')).not.toBeInTheDocument()
})

test('grade 1 is at the bottom and grade 6 at the top', async () => {
  const store = await newStore()
  open(store)
  await area(1)
  const order = screen.getAllByRole('region').map((r) => r.getAttribute('aria-labelledby'))
  expect(order).toEqual([6, 5, 4, 3, 2, 1].map((g) => `map-area-${g}`))
})

test('tapping a node opens the stage detail', async () => {
  const user = userEvent.setup()
  const store = await newStore()
  open(store)
  await user.click(within(await area(1)).getByRole('link', { name: /^ステージ 2/ }))
  expect(await screen.findByRole('heading', { name: '1ねんせい ステージ 2' })).toBeInTheDocument()
})

test('layout: nodes follow the stage count, stay inside the area and are not crowded', () => {
  for (const n of [0, 1, 2, 8, 16, 20, 30]) {
    const l = layoutArea(n)
    expect(l.nodes).toHaveLength(n + 1)
    expect(l.height).toBeGreaterThanOrEqual(540)
    for (const p of l.nodes) {
      expect(p.x).toBeGreaterThanOrEqual(40)
      expect(p.x).toBeLessThanOrEqual(320)
      expect(p.y).toBeGreaterThan(60)
      expect(p.y).toBeLessThan(l.height - 90)
    }
    for (let i = 1; i < l.nodes.length; i++) {
      const a = l.nodes[i - 1]
      const b = l.nodes[i]
      expect(b.y).toBeLessThan(a.y) // 上へ のぼる
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(62) // 点（54px）が 重ならない
    }
    // ボスは さいご（いちばん上）
    expect(l.nodes[n].y).toBe(Math.min(...l.nodes.map((p) => p.y)))
  }
  expect(layoutArea(20).height).toBeGreaterThan(layoutArea(8).height)
})
