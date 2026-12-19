import { render, screen, waitFor, within } from '@testing-library/react'
import { expOfLevel } from '../../src/core/growth'
import userEvent from '@testing-library/user-event'
import { expect, test } from 'vitest'
import App from '../../src/App'
import { parseArtManifest } from '../../src/core/art'
import { seededRng } from '../../src/core/random'
import { openStore, type Store } from '../../src/storage/db'
import { grade1Fixture } from '../fixtures'
import { makeTestContext, settled, withMonster } from './testContext'

const gradeMap = Object.fromEntries(grade1Fixture.kanji.map((k) => [k.char, 1 as const]))

const starter = (sp: string) => ({
  id: sp,
  name: sp,
  kind: 'starter',
  forms: [1, 2, 3].map((n) => `monsters/${sp}-${n}.svg`),
})
const art = parseArtManifest({
  creatures: [
    starter('seiryu'),
    starter('byakko'),
    starter('suzaku'),
    { id: 'g1-02', name: 'enemy2', kind: 'enemy', grade: 1, forms: ['enemies/g1-02.svg', 'enemies/g1-02-2.svg', 'enemies/g1-02-3.svg'] },
    { id: 'g1-01', name: 'enemy1', kind: 'enemy', grade: 1, forms: ['enemies/g1-01.svg', 'enemies/g1-01-2.svg', 'enemies/g1-01-3.svg'] },
    { id: 'g1-boss', name: 'おにおやぶん', kind: 'boss', grade: 1, forms: ['bosses/g1.svg', 'bosses/g1-2.svg', 'bosses/g1-3.svg'] },
  ],
  fallbackEnemy: { file: 'fallback-enemy.svg', name: 'fallback' },
})

const newStore = async (): Promise<Store> => withMonster(await openStore('test-companion-' + Math.random()))

test('an old Lv.1 catch is raised to the level of the battle it was caught in; a higher one stays', async () => {
  const store = await newStore()
  const T = 1_700_000_000_000
  // ステージ2（敵 Lv.8）の バトルの すぐあとに つかまえた（前は Lv.1 で 入った）
  await store.saveTestRecord({ at: T - 1000, grade: 1, type: 'read', score: 10, max: 10, items: [], kind: 'stage', stageId: 'g1-02' })
  await store.catchCreature('g1-02', 0, T)
  await store.catchCreature('g1-01', 0, T + 60_000)
  await store.addExp('g1-01', expOfLevel(12))
  await open(store, '#/stages/g1-01/battle')
  await waitFor(() => expect(screen.getByRole('button', { name: 'enemy2 Lv.8' })).toBeInTheDocument())
  expect(screen.getByRole('button', { name: 'enemy1 Lv.12' })).toBeInTheDocument()
  expect((await store.getCreature('g1-02'))?.exp).toBe(expOfLevel(8))
  expect((await store.getCreature('g1-01'))?.exp).toBe(expOfLevel(12))
})

async function open(store: Store, hash: string) {
  window.location.hash = hash
  render(<App context={makeTestContext(store, { gradeMap, rng: seededRng(5), art })} />)
  await settled()
  await screen.findByRole('heading', { name: 'だれを つれていく？' })
  return userEvent.setup()
}

const tiles = () => screen.getAllByRole('button').filter((b) => b.classList.contains('companion-tile'))
const playerName = () => document.querySelector('.battle__side--player .battle__name')?.textContent

test('shows the companion picker with the last companion selected and starts with one tap', async () => {
  const store = await newStore()
  await store.catchCreature('g1-01', 0, 1)
  await store.addExp('g1-01', expOfLevel(10))
  await store.catchCreature('g1-boss', 0, 2)
  await store.catchCreature('g1-02', 0, 3)
  await store.setCompanion('g1-01')
  const user = await open(store, '#/stages/g1-01/battle')

  // 最初の1匹が先頭、あとは学年・id の順（ボスは敵のあと）
  expect(tiles().map((t) => t.getAttribute('aria-label'))).toEqual(['seiryu Lv.1', 'enemy1 Lv.10', 'enemy2 Lv.1', 'おにおやぶん Lv.10'])
  expect(screen.getByRole('button', { name: 'enemy1 Lv.10' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: 'seiryu Lv.1' })).toHaveAttribute('aria-pressed', 'false')
  // 敵の絵は今のすがた（Lv.10 → 2段階目）で、右を向くよう反転
  const img = within(screen.getByRole('button', { name: 'enemy1 Lv.10' })).getByRole('img')
  expect(img).toHaveAttribute('src', 'art/enemies/g1-01-2.svg')
  expect(img).toHaveClass('flip')

  await user.click(screen.getByRole('button', { name: 'これで いく！' }))
  expect(await screen.findByText('1 もんめ')).toBeInTheDocument()
  expect(playerName()).toBe('enemy1')
  expect(document.querySelector('.battle__side--player .battle__level')?.textContent).toBe('Lv.10')
  const playerImg = document.querySelector('.battle__side--player img')!
  expect(playerImg).toHaveAttribute('src', 'art/enemies/g1-01-2.svg')
  expect(playerImg).toHaveClass('flip')
})

test('choosing another companion remembers it for next time', async () => {
  const store = await newStore()
  await store.catchCreature('g1-01', 0, 1)
  const user = await open(store, '#/stages/g1-01/battle')
  expect(screen.getByRole('button', { name: 'seiryu Lv.1' })).toHaveAttribute('aria-pressed', 'true')
  await user.click(screen.getByRole('button', { name: 'enemy1 Lv.1' }))
  expect(screen.getByRole('button', { name: 'enemy1 Lv.1' })).toHaveAttribute('aria-pressed', 'true')
  await user.click(screen.getByRole('button', { name: 'これで いく！' }))
  await screen.findByText(/もんめ/)
  expect(playerName()).toBe('enemy1')
  await waitFor(async () => expect(await store.getCompanion()).toBe('g1-01'))
})

test('only the starter is offered before catching anything', async () => {
  const store = await newStore()
  const user = await open(store, '#/stages/g1-01/battle')
  expect(tiles()).toHaveLength(1)
  expect(screen.getByRole('button', { name: 'seiryu Lv.1' })).toHaveAttribute('aria-pressed', 'true')
  const playerImg = within(tiles()[0]).getByRole('img')
  expect(playerImg).not.toHaveClass('flip')
  await user.click(screen.getByRole('button', { name: 'これで いく！' }))
  expect(await screen.findByText('1 もんめ')).toBeInTheDocument()
  expect(playerName()).toBe('seiryu')
})

test('creatures missing from the art manifest are not offered', async () => {
  const store = await newStore()
  await store.catchCreature('g9-99', 0, 1)
  await store.setCompanion('g9-99')
  const user = await open(store, '#/stages/g1-01/battle')
  expect(tiles()).toHaveLength(1)
  // 前回の子が対応表にいなければ、最初の1匹
  expect(screen.getByRole('button', { name: 'seiryu Lv.1' })).toHaveAttribute('aria-pressed', 'true')
  await user.click(screen.getByRole('button', { name: 'これで いく！' }))
  await screen.findByText(/もんめ/)
  expect(playerName()).toBe('seiryu')
  // 記録は消さない
  expect(await store.getCreature('g9-99')).not.toBeNull()
})
