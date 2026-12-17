import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test } from 'vitest'
import App from '../../src/App'
import type { GradeStages } from '../../src/core/stages'
import type { Grade } from '../../src/core/types'
import { openStore, type Store } from '../../src/storage/db'
import { buildRoadGraph } from '../../src/core/roads'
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

const area = async (grade: number) => screen.findByRole('region', { name: new RegExp(`^ワールド${grade}（${11 - grade}きゅう）`) })

test('each playable grade is an area with one node per stage plus the boss', async () => {
  const store = await newStore()
  open(store)
  const g1 = await area(1)
  expect(within(g1).getAllByRole('link')).toHaveLength(3)
  expect(within(await area(2)).getAllByRole('link')).toHaveLength(4)
  // 開いている 点は すぐ バトル、とじている 点は ステージの ページ（いけないよ の 案内）
  expect(within(g1).getByRole('link', { name: /^ステージ 1/ })).toHaveAttribute('href', '#/stages/g1-01/battle')
  expect(within(g1).getByRole('link', { name: /^ステージ 2/ })).toHaveAttribute('href', '#/stages/g1-02')
  expect(within(g1).getByRole('link', { name: /^ボス/ })).toHaveAttribute('href', '#/stages/g1-boss')
})

test('the area banner shows the grade and the area name from the art manifest', async () => {
  const store = await newStore()
  const art = { ...artFixture, areas: { 1: { name: 'はじまりの そうげん', mapBg: 'art/bg/map-1.webp', battleBg: 'art/bg/battle-1.webp' } } }
  render(<App context={makeTestContext(store, { availableGrades: [1], art })} />)
  expect(await screen.findByRole('heading', { name: 'ワールド1（10きゅう） はじまりの そうげん' })).toBeInTheDocument()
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
  expect(boss).toHaveAttribute('href', '#/stages/g1-boss/boss')
})

test('the companion stands on the first stage not cleared yet (across grades)', async () => {
  const store = await newStore()
  await clear(store, 'g1-01', 'g1-02', 'g1-boss', 'g2-01')
  open(store)
  const here = await screen.findByRole('link', { name: /いま ここ/ })
  expect(here).toHaveAttribute('href', '#/stages/g2-02/battle')
  const spot = here.closest('.map-spot')!
  await waitFor(() => expect(spot.querySelector('.map-companion img')).toHaveAttribute('src', 'art/monsters/seiryu-1.svg'))
  expect(document.querySelectorAll('.map-companion')).toHaveLength(1)
})

test('the companion waits at the boss when only the boss is left', async () => {
  const store = await newStore()
  await clear(store, 'g1-01', 'g1-02')
  open(store)
  expect(await screen.findByRole('link', { name: /いま ここ/ })).toHaveAttribute('href', '#/stages/g1-boss/boss')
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

test('tapping an open node goes straight into the battle (who to take along comes first)', async () => {
  const user = userEvent.setup()
  const store = await newStore()
  open(store)
  await user.click(within(await area(1)).getByRole('link', { name: /^ステージ 1/ }))
  expect(await screen.findByRole('heading', { name: 'だれを つれていく？' })).toBeInTheDocument()
  expect(window.location.hash).toBe('#/stages/g1-01/battle')
})

test('tapping an open boss goes straight into the boss battle; a locked boss shows how many are left', async () => {
  const user = userEvent.setup()
  const store = await newStore()
  await clear(store, 'g1-01')
  const first = open(store)
  await user.click(within(await area(1)).getByRole('link', { name: /^ボス/ }))
  expect(await screen.findByText('ステージを ぜんぶ クリアすると ちょうせん できるよ（あと 1こ）')).toBeInTheDocument()
  first.unmount()
  await clear(store, 'g1-02')
  window.location.hash = '#/stages'
  open(store)
  await user.click(within(await area(1)).getByRole('link', { name: /^ボス/ }))
  expect(await screen.findByRole('heading', { name: 'だれを つれていく？' })).toBeInTheDocument()
  expect(window.location.hash).toBe('#/stages/g1-boss/boss')
})

const roadOfCount = (n: number) => buildRoadGraph(Array.from({ length: n }, (_, i) => `g1-${String(i + 1).padStart(2, '0')}`))

test('layout: nodes follow the road graph, stay inside the area and are not crowded', () => {
  for (const n of [0, 1, 2, 7, 8, 12, 16, 20, 30]) {
    const g = roadOfCount(n)
    const l = layoutArea(g)
    expect(l.nodes).toHaveLength(n + 1)
    expect(l.height).toBeGreaterThanOrEqual(540)
    for (const p of l.nodes) {
      expect(p.x).toBeGreaterThanOrEqual(40)
      expect(p.x).toBeLessThanOrEqual(320)
      expect(p.y).toBeGreaterThan(60)
      expect(p.y).toBeLessThan(l.height - 90)
    }
    // 道で つながる 点は 上へ のぼる
    g.preds.forEach((ps, i) => ps.forEach((p) => expect(l.nodes[i].y).toBeLessThan(l.nodes[p].y)))
    // 点（54px）が 重ならない
    for (let i = 0; i < l.nodes.length; i++) {
      for (let j = i + 1; j < l.nodes.length; j++) {
        const a = l.nodes[i]
        const b = l.nodes[j]
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(62)
      }
    }
    // ボスは さいご（いちばん上）
    expect(l.nodes[n].y).toBe(Math.min(...l.nodes.map((p) => p.y)))
  }
  expect(layoutArea(roadOfCount(20)).height).toBeGreaterThan(layoutArea(roadOfCount(8)).height)
})

test('layout: the two sides of a fork stand side by side, left and right', () => {
  const l = layoutArea(roadOfCount(8)) // 1→2→{3→4 | 5→6}→7→8
  expect(l.nodes[2].y).toBe(l.nodes[4].y)
  expect(l.nodes[3].y).toBe(l.nodes[5].y)
  expect(l.nodes[2].x).toBeLessThan(l.nodes[4].x)
  expect(l.nodes[3].x).toBeLessThan(l.nodes[5].x)
  // 道は 分かれて また 合わさる（曲線）
  expect(l.path).toMatch(/C/)
})

/** 1年が 8ステージ: 1→2→{3→4 | 5→6}→7→8 */
const forkGrade: GradeStages[] = [
  {
    grade: 1,
    bossId: 'g1-boss',
    stages: Array.from({ length: 8 }, (_, index) => ({ id: `g1-0${index + 1}`, grade: 1 as Grade, index, chars: ['一'] })),
  },
]
const openFork = (store: Store) => render(<App context={makeTestContext(store, { availableGrades: [1], stages: forkGrade })} />)
const node = (a: HTMLElement, n: number) => within(a).getByRole('link', { name: new RegExp(`^ステージ ${n}( |$)`) })

test('locked stages are greyed with a lock and tapping one shows the locked message', async () => {
  const user = userEvent.setup()
  const store = await newStore()
  open(store)
  const g1 = await area(1)
  expect(node(g1, 1).getAttribute('aria-label')).not.toMatch(/ロック/)
  const second = node(g1, 2)
  expect(second.getAttribute('aria-label')).toMatch(/ロック/)
  expect(second).toHaveClass('map-node--locked')
  expect(second.querySelector('.map-lock')).toBeInTheDocument()
  // 学年ごとに 最初の ステージは ひらいている
  expect(node(await area(2), 1).getAttribute('aria-label')).not.toMatch(/ロック/)
  await user.click(second)
  expect(await screen.findByText('まえの ステージを クリアすると いけるよ')).toBeInTheDocument()
})

test('a fork: clearing the stage before it opens both sides; the companion goes furthest along', async () => {
  const store = await newStore()
  await clear(store, 'g1-01', 'g1-02', 'g1-03')
  openFork(store)
  const a = await area(1)
  const locked = (n: number) => /ロック/.test(node(a, n).getAttribute('aria-label')!)
  expect([1, 2, 3, 4, 5, 6, 7, 8].map(locked)).toEqual([false, false, false, false, false, true, true, true])
  expect(await screen.findByRole('link', { name: /いま ここ/ })).toHaveAttribute('href', '#/stages/g1-04/battle')
})

test('a fork with neither side started: the companion takes the lower number', async () => {
  const store = await newStore()
  await clear(store, 'g1-01', 'g1-02')
  openFork(store)
  expect(await screen.findByRole('link', { name: /いま ここ/ })).toHaveAttribute('href', '#/stages/g1-03/battle')
})

test('the merge opens from either side; the boss still needs every stage', async () => {
  const store = await newStore()
  await clear(store, 'g1-01', 'g1-02', 'g1-05', 'g1-06')
  openFork(store)
  const a = await area(1)
  const locked = (n: number) => /ロック/.test(node(a, n).getAttribute('aria-label')!)
  expect([1, 2, 3, 4, 5, 6, 7, 8].map(locked)).toEqual([false, false, false, true, false, false, false, true])
  expect(await screen.findByRole('link', { name: /いま ここ/ })).toHaveAttribute('href', '#/stages/g1-07/battle')
  expect(within(a).getByText('ボス（あと 4こ）')).toBeInTheDocument()
})
