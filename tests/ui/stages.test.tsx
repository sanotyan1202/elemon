import { render, screen, within } from '@testing-library/react'
import { beforeEach, expect, test } from 'vitest'
import App from '../../src/App'
import { openStore, type Store } from '../../src/storage/db'
import { makeTestContext, withMonster } from './testContext'

beforeEach(() => {
  window.location.hash = '#/stages'
})

const newStore = async (): Promise<Store> => withMonster(await openStore('test-stages-' + Math.random()))

const open = (store: Store, availableGrades: (1 | 2)[] = [1]) =>
  render(<App context={makeTestContext(store, { availableGrades })} />)

test('lists stages per grade with stars for cleared ones', async () => {
  const store = await newStore()
  await store.recordStageTest('g1-01', 'read', 100, 0, 1)
  await store.recordStageTest('g1-01', 'write', 100, 0, 2)
  open(store)
  expect(await screen.findByRole('heading', { name: '1ねんせい' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'ステージ 1 クリア' })).toHaveAttribute('href', '#/stages/g1-01')
  expect(screen.getByRole('link', { name: 'ステージ 2' })).toHaveAttribute('href', '#/stages/g1-02')
})

test('locks the boss until every stage of the grade is cleared and says how many are left', async () => {
  const store = await newStore()
  await store.recordStageTest('g1-01', 'read', 100, 0, 1)
  await store.recordStageTest('g1-01', 'write', 100, 0, 2)
  open(store)
  expect(await screen.findByText(/ぜんぶ クリアすると ちょうせん できるよ（あと 1こ）/)).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: /ボス/ })).not.toBeInTheDocument()
})

test('opens the boss once every stage is cleared', async () => {
  const store = await newStore()
  for (const id of ['g1-01', 'g1-02']) {
    await store.recordStageTest(id, 'read', 100, 0, 1)
    await store.recordStageTest(id, 'write', 100, 0, 2)
  }
  open(store)
  expect(await screen.findByRole('link', { name: /ボス/ })).toHaveAttribute('href', '#/stages/g1-boss')
})

test('stage detail shows the ten kanji and the best scores', async () => {
  const store = await newStore()
  await store.recordStageTest('g1-02', 'read', 100, 0, 1)
  await store.recordStageTest('g1-02', 'write', 80, 0, 2)
  window.location.hash = '#/stages/g1-02'
  open(store)
  const chars = within(await screen.findByRole('list', { name: 'このステージの かんじ' })).getAllByRole('listitem')
  expect(chars.map((li) => li.textContent)).toEqual(['六', '七', '八', '九', '十'])
  expect(screen.getByRole('link', { name: /れんしゅう/ })).toHaveTextContent('さいこう 0/10')
  expect(screen.getByRole('link', { name: /よみテスト/ })).toHaveTextContent('さいこう 100てん ★')
  expect(screen.getByRole('link', { name: /かきテスト/ })).toHaveTextContent('さいこう 80てん')
  expect(screen.getByRole('link', { name: /かきテスト/ })).not.toHaveTextContent('★')
})

test('boss detail has only the challenge button', async () => {
  const store = await newStore()
  for (const id of ['g1-01', 'g1-02']) {
    await store.recordStageTest(id, 'read', 100, 0, 1)
    await store.recordStageTest(id, 'write', 100, 0, 2)
  }
  window.location.hash = '#/stages/g1-boss'
  open(store)
  expect(await screen.findByRole('link', { name: 'ちょうせん' })).toHaveAttribute('href', '#/stages/g1-boss/boss')
  expect(screen.queryByRole('link', { name: /れんしゅう/ })).not.toBeInTheDocument()
})
