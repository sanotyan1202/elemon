import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, test } from 'vitest'
import App from '../../src/App'
import { openStore, type Store } from '../../src/storage/db'
import { clearStages, makeTestContext, withMonster } from './testContext'

beforeEach(() => {
  window.location.hash = '#/stages'
})

const newStore = async (): Promise<Store> => withMonster(await openStore('test-stages-' + Math.random()))

const open = (store: Store, availableGrades: (1 | 2)[] = [1]) =>
  render(<App context={makeTestContext(store, { availableGrades })} />)

const LOCKED = 'まえの ステージを クリアすると いけるよ'
const PICKER = 'だれを つれていく？'

test('an open stage page goes straight into the mixed battle (no じゅんび, no separate battles)', async () => {
  window.location.hash = '#/stages/g1-01'
  open(await newStore())
  expect(await screen.findByRole('heading', { name: PICKER })).toBeInTheDocument()
  expect(window.location.hash).toBe('#/stages/g1-01/battle')
  expect(screen.queryByText(/じゅんび|よみバトル|かきバトル/)).not.toBeInTheDocument()
})

test('a locked stage: the page says to clear the stage before, with no buttons', async () => {
  window.location.hash = '#/stages/g1-02'
  open(await newStore())
  expect(await screen.findByText(LOCKED)).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'ワールド1（1ねんせい） ステージ 2' })).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: /じゅんび|バトル/ })).not.toBeInTheDocument()
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'ステージへ' })).toHaveAttribute('href', '#/stages')
})

test('a direct URL to the battle of a locked stage goes to the locked message', async () => {
  window.location.hash = '#/stages/g1-02/battle'
  open(await newStore())
  expect(await screen.findByText(LOCKED)).toBeInTheDocument()
  expect(window.location.hash).toBe('#/stages/g1-02')
})

test.each(['practice', 'read', 'write'])('the old %s URL of an open stage goes to the mixed battle', async (old) => {
  window.location.hash = `#/stages/g1-01/${old}`
  open(await newStore())
  expect(await screen.findByRole('heading', { name: PICKER })).toBeInTheDocument()
  expect(window.location.hash).toBe('#/stages/g1-01/battle')
})

test.each(['practice', 'read', 'write'])('the old %s URL of a locked stage goes to the locked message', async (old) => {
  window.location.hash = `#/stages/g1-02/${old}`
  open(await newStore())
  expect(await screen.findByText(LOCKED)).toBeInTheDocument()
  expect(window.location.hash).toBe('#/stages/g1-02')
})

test('an old URL of an unknown stage goes to the map', async () => {
  window.location.hash = '#/stages/g9-99/read'
  open(await newStore())
  await waitFor(() => expect(window.location.hash).toBe('#/stages'))
})

test('a locked boss page says how many stages are left', async () => {
  const store = await clearStages(await newStore(), 'g1-01')
  window.location.hash = '#/stages/g1-boss'
  open(store)
  expect(await screen.findByText('ステージを ぜんぶ クリアすると ちょうせん できるよ（あと 1こ）')).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'ちょうせん' })).not.toBeInTheDocument()
})

test('an open boss page goes straight into the boss battle', async () => {
  const store = await clearStages(await newStore(), 'g1-01', 'g1-02')
  window.location.hash = '#/stages/g1-boss'
  open(store)
  expect(await screen.findByRole('heading', { name: PICKER })).toBeInTheDocument()
  expect(window.location.hash).toBe('#/stages/g1-boss/boss')
})
