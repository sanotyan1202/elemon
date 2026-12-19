import { render, screen, within } from '@testing-library/react'
import { expOfLevel } from '../../src/core/growth'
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
  const store = await storeWithExp('byakko', expOfLevel(15))
  render(<App context={makeTestContext(store)} />)
  expect(await screen.findByRole('img', { name: 'byakko' })).toHaveAttribute('src', expect.stringContaining('byakko-2.svg'))
  expect(screen.getByText('byakko')).toBeInTheDocument()
  expect(screen.getByText('Lv.15')).toBeInTheDocument()
  expect(screen.getByText('つぎの レベルまで あと 425 けいけんち')).toBeInTheDocument()
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0')
  // しんかする レベルは 見せない
  expect(screen.queryByText(/しんかまで|さいごの すがた/)).not.toBeInTheDocument()
  expect(screen.queryByText(/おぼえた かんじ/)).not.toBeInTheDocument()
  const names = within(screen.getByRole('navigation')).getAllByRole('link').map((a) => a.textContent)
  expect(names).toEqual(['ステージ', 'ずかん', 'モンスター', 'きろく'])
  expect(screen.getByRole('link', { name: 'ステージ' })).toHaveAttribute('href', '#/stages')
  expect(screen.getByRole('link', { name: 'せってい' })).toBeInTheDocument()
})

test('monster screen shows stars per grade', async () => {
  const store = await storeWithExp('seiryu', 100)
  await store.recordStageTest('g1-02', 'read', 100, 3)
  window.location.hash = '#/monster'
  render(<App context={makeTestContext(store, { availableGrades: [1, 2] })} />)
  expect(await screen.findByText('ワールド1（10きゅう）')).toBeInTheDocument()
  expect(screen.getByText('★ 1/2')).toBeInTheDocument()
  expect(screen.getByText('ボス まだ')).toBeInTheDocument()
  expect(screen.queryByText(/ワールド2/)).not.toBeInTheDocument()
  expect(screen.getByText('Lv.2')).toBeInTheDocument()
})

test('starter detail at the last form still shows the way to the next level', async () => {
  const store = await storeWithExp('suzaku', expOfLevel(40) + 330)
  window.location.hash = '#/zukan/suzaku'
  render(<App context={makeTestContext(store)} />)
  expect(await screen.findByText('つぎの レベルまで あと 720 けいけんち')).toBeInTheDocument()
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '31')
  expect(screen.queryByText(/さいごの すがた|しんかまで/)).not.toBeInTheDocument()
  // いちばん上の 大きな絵（しんかの ならびより 先）
  expect(screen.getAllByRole('img', { name: 'suzaku' })[0]).toHaveAttribute('src', expect.stringContaining('suzaku-3.svg'))
  expect(screen.getAllByRole('img', { name: 'suzaku' })).toHaveLength(4)
})
