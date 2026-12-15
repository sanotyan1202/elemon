import { render, screen, within } from '@testing-library/react'
import { beforeEach, expect, test } from 'vitest'
import App from '../../src/App'
import { openStore } from '../../src/storage/db'
import { makeTestContext, withMonster } from './testContext'

beforeEach(() => {
  window.location.hash = '#/'
})

const gradeMap = { 山: 1, 川: 1, 木: 1, 本: 2 } as const

test('shows the monster, its name, level and learned count on home', async () => {
  const store = await withMonster(await openStore('test-home-' + Math.random()), 'byakko', 85)
  render(<App context={makeTestContext(store, { gradeMap: { ...gradeMap } })} />)
  expect(await screen.findByRole('img', { name: 'byakko2' })).toBeInTheDocument()
  expect(screen.getByText('byakko2')).toBeInTheDocument()
  expect(screen.getByText(/Lv\.9/)).toBeInTheDocument()
  expect(screen.getByText('おぼえた かんじ 85じ')).toBeInTheDocument()
  const names = within(screen.getByRole('navigation')).getAllByRole('link').map((a) => a.textContent)
  expect(names).toEqual(['れんしゅう', 'しょうテスト', 'モンスター', 'きろく'])
  expect(screen.getByRole('link', { name: 'せってい' })).toBeInTheDocument()
})

test('MonsterScreen lists learned kanji per available grade and the kanji left to the next level', async () => {
  const store = await withMonster(await openStore('test-ms-' + Math.random()), 'seiryu', 78)
  for (const c of ['山', '本']) {
    await store.recordAnswer(`${c}:read`, c, 'read', true, 10)
    await store.recordAnswer(`${c}:write`, c, 'write', true, 11)
  }
  window.location.hash = '#/monster'
  render(<App context={makeTestContext(store, { gradeMap: { ...gradeMap }, availableGrades: [1, 2] })} />)
  expect(await screen.findByText('1ねん 1/3 じ')).toBeInTheDocument()
  expect(screen.getByText('2ねん 1/1 じ')).toBeInTheDocument()
  expect(screen.queryByText(/3ねん/)).not.toBeInTheDocument()
  expect(screen.getByText('つぎの レベルまで あと 2じ')).toBeInTheDocument()
  expect(screen.getByText('つぎの すがたまで あと 2じ')).toBeInTheDocument()
})

test('MonsterScreen says it is the last form at stage 5', async () => {
  const store = await withMonster(await openStore('test-ms-' + Math.random()), 'suzaku', 700)
  window.location.hash = '#/monster'
  render(<App context={makeTestContext(store, { gradeMap: { ...gradeMap }, availableGrades: [1] })} />)
  expect(await screen.findByText('さいごの すがた')).toBeInTheDocument()
})
