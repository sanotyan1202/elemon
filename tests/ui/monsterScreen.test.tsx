import { render, screen, within } from '@testing-library/react'
import { beforeEach, expect, test } from 'vitest'
import App from '../../src/App'
import { openStore } from '../../src/storage/db'
import { makeTestContext, withMonster } from './testContext'

beforeEach(() => {
  window.location.hash = '#/'
})

/** exp を足すために、モンスターを選んだあとステージを1つクリア扱いにする */
async function storeWithExp(species: 'seiryu' | 'byakko' | 'suzaku', exp: number) {
  const store = await withMonster(await openStore('test-home-' + Math.random()), species)
  if (exp > 0) {
    await store.recordStageTest('g1-01', 'read', 100, 1)
    await store.recordStageTest('g1-01', 'write', 100, 2)
    await store.addExp(species, exp)
  }
  return store
}

test('home shows the stage button first and the exp bar instead of learned kanji', async () => {
  const store = await storeWithExp('byakko', 1400)
  render(<App context={makeTestContext(store)} />)
  expect(await screen.findByRole('img', { name: 'byakko' })).toHaveAttribute('src', expect.stringContaining('byakko-2.svg'))
  expect(screen.getByText('byakko')).toBeInTheDocument()
  expect(screen.getByText('Lv.15')).toBeInTheDocument()
  expect(screen.getByText(/しんかまで あと 2840 けいけんち/)).toBeInTheDocument()
  expect(screen.queryByText(/おぼえた かんじ/)).not.toBeInTheDocument()
  const names = within(screen.getByRole('navigation')).getAllByRole('link').map((a) => a.textContent)
  expect(names).toEqual(['ステージ', 'じゆうれんしゅう', 'がくねんテスト', 'モンスター', 'きろく'])
  expect(screen.getByRole('link', { name: 'ステージ' })).toHaveAttribute('href', '#/stages')
  expect(screen.getByRole('link', { name: 'せってい' })).toBeInTheDocument()
})

test('monster screen shows stars per grade', async () => {
  const store = await storeWithExp('seiryu', 100)
  await store.recordStageTest('g1-02', 'read', 100, 3)
  window.location.hash = '#/monster'
  render(<App context={makeTestContext(store, { availableGrades: [1, 2] })} />)
  expect(await screen.findByText('1ねん ★ 1/2')).toBeInTheDocument()
  expect(screen.getByText('ボス まだ')).toBeInTheDocument()
  expect(screen.queryByText(/2ねん/)).not.toBeInTheDocument()
  expect(screen.getByText('Lv.2')).toBeInTheDocument()
  expect(screen.getByText(/しんかまで あと 1200 けいけんち/)).toBeInTheDocument()
})

test('monster screen says it is the last form at stage 5', async () => {
  const store = await storeWithExp('suzaku', 21000)
  window.location.hash = '#/monster'
  render(<App context={makeTestContext(store)} />)
  expect(await screen.findByText('さいごの すがた')).toBeInTheDocument()
  expect(screen.getByRole('img', { name: 'suzaku' })).toHaveAttribute('src', expect.stringContaining('suzaku-5.svg'))
})
