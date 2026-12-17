import { readFileSync } from 'node:fs'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test } from 'vitest'
import App from '../../src/App'
import { parseArtManifest } from '../../src/core/art'
import type { GradeMap } from '../../src/core/types'
import type { AppContextValue } from '../../src/ui/AppContext'
import manifestJson from '../../public/art/art-manifest.json'
import { openStore } from '../../src/storage/db'
import { makeTestContext, settled, withMonster } from './testContext'

beforeEach(() => {
  window.location.hash = '#/'
})

async function setup(gradeMap: GradeMap, bossBeaten: boolean, overrides: Partial<AppContextValue> = {}) {
  const store = await withMonster(await openStore('test-kanji-text-' + Math.random()))
  if (bossBeaten) await store.recordBoss('g1-boss', 10, 10, 1)
  render(<App context={makeTestContext(store, { gradeMap, ...overrides })} />)
  await settled()
  return { store, user: userEvent.setup() }
}

test('before any boss is beaten the home text is all hiragana', async () => {
  await setup({ 記: 1, 録: 1 }, false)
  expect(await screen.findByRole('link', { name: 'きろく' })).toBeInTheDocument()
  expect(screen.queryByText('記録')).toBeNull()
})

test('after the world 1 boss, words made only of world-1 kanji are written in kanji (no furigana)', async () => {
  await setup({ 記: 1, 録: 1 }, true)
  const link = await screen.findByRole('link', { name: '記録' })
  expect(link.textContent).toBe('記録')
})

test('a word with a kanji not learned yet stays all hiragana (no mixed writing)', async () => {
  await setup({ 記: 1, 録: 2 }, true)
  // 録 は ワールド2 の 漢字: 「記ろく」 には しない
  expect(await screen.findByRole('link', { name: 'きろく' })).toBeInTheDocument()
  expect(screen.queryByText(/記/)).toBeNull()
})

test('zukan descriptions use the learned kanji too (with the real kanji table)', async () => {
  const realMap = JSON.parse(readFileSync('public/data/kanji-grades.json', 'utf8')) as GradeMap
  window.location.hash = '#/zukan/seiryu'
  await setup(realMap, false, { art: parseArtManifest(manifestJson) })
  await waitFor(() =>
    expect(document.querySelector('.zukan-desc')?.textContent).toBe('あおい うろこの りゅうの こ。みずを あやつって、そらを すいすい およぐよ。'),
  )
})

test('after the world 1 boss, only grade-1 kanji appear in a zukan description', async () => {
  const realMap = JSON.parse(readFileSync('public/data/kanji-grades.json', 'utf8')) as GradeMap
  window.location.hash = '#/zukan/seiryu'
  await setup(realMap, true, { art: parseArtManifest(manifestJson) })
  // 青・子・水・空 は 1年、泳 は 3年（まだ ひらがな）
  await waitFor(() =>
    expect(document.querySelector('.zukan-desc')?.textContent).toBe('青い うろこの りゅうの 子。水を あやつって、空を すいすい およぐよ。'),
  )
})

test('the text changes after the boss is beaten (recomputed when the screen changes)', async () => {
  const { store, user } = await setup({ 記: 1, 録: 1 }, false)
  expect(await screen.findByRole('link', { name: 'きろく' })).toBeInTheDocument()
  await store.recordBoss('g1-boss', 10, 10, 1)
  await user.click(screen.getByRole('link', { name: 'きろく' }))
  expect(await screen.findByRole('heading', { name: '記録' })).toBeInTheDocument()
})
