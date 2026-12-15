import { render, screen } from '@testing-library/react'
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
  await store.recordStageTest('g1-01', 'read', 100, 1)
  await store.recordStageTest('g1-01', 'write', 100, 2)
  open(store)
  expect(await screen.findByRole('heading', { name: '1ねんせい' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'ステージ 1 クリア' })).toHaveAttribute('href', '#/stages/g1-01')
  expect(screen.getByRole('link', { name: 'ステージ 2' })).toHaveAttribute('href', '#/stages/g1-02')
})

test('locks the boss until every stage of the grade is cleared and says how many are left', async () => {
  const store = await newStore()
  await store.recordStageTest('g1-01', 'read', 100, 1)
  await store.recordStageTest('g1-01', 'write', 100, 2)
  open(store)
  expect(await screen.findByText(/ぜんぶ クリアすると ちょうせん できるよ（あと 1こ）/)).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: /ボス/ })).not.toBeInTheDocument()
})

test('opens the boss once every stage is cleared', async () => {
  const store = await newStore()
  for (const id of ['g1-01', 'g1-02']) {
    await store.recordStageTest(id, 'read', 100, 1)
    await store.recordStageTest(id, 'write', 100, 2)
  }
  open(store)
  expect(await screen.findByRole('link', { name: /ボス/ })).toHaveAttribute('href', '#/stages/g1-boss')
})

test('stage detail shows the best scores (no kanji list)', async () => {
  const store = await newStore()
  await store.recordPractice('g1-02', 5)
  await store.recordStageTest('g1-02', 'read', 100, 1)
  await store.recordStageTest('g1-02', 'write', 80, 2)
  window.location.hash = '#/stages/g1-02'
  open(store)
  expect(await screen.findByRole('link', { name: /じゅんび/ })).toHaveTextContent('さいこう 5/5')
  expect(screen.queryByRole('list', { name: 'このステージの かんじ' })).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: /よみバトル/ })).toHaveTextContent('さいこう 100てん ★')
  expect(screen.getByRole('link', { name: /かきバトル/ })).toHaveTextContent('さいこう 80てん')
  expect(screen.getByRole('link', { name: /かきバトル/ })).not.toHaveTextContent('★')
  expect(screen.queryByText(/れんしゅう|テスト/)).not.toBeInTheDocument()
})

test('before the practice is cleared, the tests cannot be pressed and the detail says how to open them', async () => {
  const store = await newStore()
  await store.recordPractice('g1-02', 3)
  window.location.hash = '#/stages/g1-02'
  open(store)
  expect(await screen.findByText('じゅんびを クリアすると ちょうせん できるよ（4もじ いじょう せいこう）')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /じゅんび/ })).toHaveAttribute('href', '#/stages/g1-02/practice')
  expect(screen.getByRole('button', { name: /よみバトル/ })).toBeDisabled()
  expect(screen.getByRole('button', { name: /かきバトル/ })).toBeDisabled()
  expect(screen.queryByRole('link', { name: /バトル/ })).not.toBeInTheDocument()
  expect(screen.queryByText(/じゅんび クリア！/)).not.toBeInTheDocument()
})

test('after the practice is cleared (old records count too), the tests open', async () => {
  const store = await newStore()
  // ルールが変わる前の練習の記録（4/5 = 8割）
  await store.recordPractice('g1-02', 4)
  window.location.hash = '#/stages/g1-02'
  open(store)
  expect(await screen.findByText('じゅんび クリア！ バトルに ちょうせん できるよ')).toBeInTheDocument()
  expect(screen.queryByText(/なかまに なりやすさ/)).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: /よみバトル/ })).toHaveAttribute('href', '#/stages/g1-02/read')
  expect(screen.getByRole('link', { name: /かきバトル/ })).toHaveAttribute('href', '#/stages/g1-02/write')
  expect(screen.queryByText(/クリアすると ちょうせん/)).not.toBeInTheDocument()
})

test('boss detail has only the challenge button', async () => {
  const store = await newStore()
  for (const id of ['g1-01', 'g1-02']) {
    await store.recordStageTest(id, 'read', 100, 1)
    await store.recordStageTest(id, 'write', 100, 2)
  }
  window.location.hash = '#/stages/g1-boss'
  open(store)
  expect(await screen.findByRole('link', { name: 'ちょうせん' })).toHaveAttribute('href', '#/stages/g1-boss/boss')
  expect(screen.queryByRole('link', { name: /じゅんび/ })).not.toBeInTheDocument()
})
