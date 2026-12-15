import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import App from '../../src/App'
import { loadAvailableGrades } from '../../src/core/data'
import { openStore } from '../../src/storage/db'
import { makeTestContext, settled, withMonster } from './testContext'

beforeEach(() => {
  window.location.hash = '#/'
})

async function renderApp(overrides = {}) {
  const store = await withMonster(await openStore('test-credits-' + Math.random()))
  render(<App context={makeTestContext(store, overrides)} />)
  await settled()
}

test('ホームの「しゅってん」から出典ページに行ける', async () => {
  await renderApp()
  await userEvent.click(screen.getByRole('link', { name: 'しゅってん' }))
  expect(screen.getByText(/KanjiVG/)).toBeInTheDocument()
  expect(screen.getByText(/CC BY-SA 3\.0/)).toBeInTheDocument()
  expect(screen.getByText(/Ulrich Apel/)).toBeInTheDocument()
  expect(screen.getByText(/点列に変換して利用しています。表示には元のパスも使っています/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'https://creativecommons.org/licenses/by-sa/3.0/' })).toHaveAttribute(
    'href',
    'https://creativecommons.org/licenses/by-sa/3.0/',
  )
  expect(screen.getByText(/変換した筆画データも、元と同じライセンスで共有します/)).toBeInTheDocument()
  expect(screen.getByText(/例文は AI が書き、AI が確認しました。人の目による確認はしていません/)).toBeInTheDocument()
  expect(screen.getByText(/学年別漢字配当表/)).toBeInTheDocument()
  expect(screen.getByText(/音訓の小・中・高等学校段階別割り振り表/)).toBeInTheDocument()
})

test('credits the music and pictures as made for this app', async () => {
  await renderApp()
  await userEvent.click(screen.getByRole('link', { name: 'しゅってん' }))
  expect(
    screen.getByText(/おんがく・こうかおん・モンスターの え: このアプリのために AI（Claude）が つくったもの/),
  ).toBeInTheDocument()
})

test('available が [1,2] のとき 3〜6年は「じゅんびちゅう」で押せない', async () => {
  await renderApp({ availableGrades: [1, 2] })
  await userEvent.click(screen.getByRole('link', { name: 'がくねんテスト' }))
  expect(screen.getByRole('link', { name: '1ねん' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: '2ねん' })).toBeInTheDocument()
  for (const g of [3, 4, 5, 6]) {
    const b = screen.getByRole('button', { name: `${g}ねんじゅんびちゅう` })
    expect(b).toBeDisabled()
    expect(screen.queryByRole('link', { name: `${g}ねん` })).not.toBeInTheDocument()
  }
})

describe('データのない学年のURL', () => {
  for (const [hash, heading] of [
    ['#/test/3', 'なんねんせいの テスト？'],
    ['#/test/3/read', 'なんねんせいの テスト？'],
    ['#/test/3/write', 'なんねんせいの テスト？'],
    ['#/practice/3', 'なんねんせいの かんじ？'],
    ['#/practice/3/%E4%B8%80', 'なんねんせいの かんじ？'],
  ]) {
    test(`${hash} は学年えらびに戻る`, async () => {
      window.location.hash = hash
      await renderApp({ availableGrades: [1, 2] })
      expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: '1ねん' })).toBeInTheDocument()
    })
  }

  test('データのある学年のURLはそのまま開ける', async () => {
    window.location.hash = '#/test/1'
    await renderApp({ availableGrades: [1, 2] })
    expect(screen.queryByRole('heading', { name: 'なんねんせいの テスト？' })).not.toBeInTheDocument()
  })
})

describe('loadAvailableGrades', () => {
  afterEach(() => vi.unstubAllGlobals())
  const stub = (res: () => Promise<unknown>) => vi.stubGlobal('fetch', vi.fn(res))

  test('grades.json が取れないときは全学年', async () => {
    stub(() => Promise.reject(new Error('offline')))
    expect(await loadAvailableGrades()).toEqual([1, 2, 3, 4, 5, 6])
    stub(async () => ({ ok: false, status: 404, json: async () => ({}) }))
    expect(await loadAvailableGrades()).toEqual([1, 2, 3, 4, 5, 6])
  })

  test('取れたらその学年だけ', async () => {
    stub(async () => ({ ok: true, status: 200, json: async () => ({ available: [1, 2] }) }))
    expect(await loadAvailableGrades()).toEqual([1, 2])
  })
})

test('全学年そろっていれば全部リンク', async () => {
  await renderApp()
  await userEvent.click(screen.getByRole('link', { name: 'じゆうれんしゅう' }))
  for (const g of [1, 2, 3, 4, 5, 6]) expect(screen.getByRole('link', { name: `${g}ねん` })).toBeInTheDocument()
  expect(screen.queryByText('じゅんびちゅう')).not.toBeInTheDocument()
})
