import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test } from 'vitest'
import App from '../../src/App'
import { openStore } from '../../src/storage/db'
import { makeTestContext } from './testContext'

beforeEach(() => {
  window.location.hash = '#/'
})

async function renderApp(overrides = {}) {
  const store = await openStore('test-credits-' + Math.random())
  render(<App context={makeTestContext(store, overrides)} />)
}

test('ホームの「しゅってん」から出典ページに行ける', async () => {
  await renderApp()
  await userEvent.click(screen.getByRole('link', { name: 'しゅってん' }))
  expect(screen.getByText(/KanjiVG/)).toBeInTheDocument()
  expect(screen.getByText(/CC BY-SA 3\.0/)).toBeInTheDocument()
  expect(screen.getByText(/Ulrich Apel/)).toBeInTheDocument()
  expect(screen.getByText(/点列に変換して利用/)).toBeInTheDocument()
  expect(screen.getByText(/学年別漢字配当表/)).toBeInTheDocument()
  expect(screen.getByText(/音訓の小・中・高等学校段階別割り振り表/)).toBeInTheDocument()
})

test('available が [1,2] のとき 3〜6年は「じゅんびちゅう」で押せない', async () => {
  await renderApp({ availableGrades: [1, 2] })
  await userEvent.click(screen.getByRole('link', { name: 'しょうテスト' }))
  expect(screen.getByRole('link', { name: '1ねん' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: '2ねん' })).toBeInTheDocument()
  for (const g of [3, 4, 5, 6]) {
    const b = screen.getByRole('button', { name: `${g}ねんせいじゅんびちゅう` })
    expect(b).toBeDisabled()
    expect(screen.queryByRole('link', { name: `${g}ねん` })).not.toBeInTheDocument()
  }
})

test('全学年そろっていれば全部リンク', async () => {
  await renderApp()
  await userEvent.click(screen.getByRole('link', { name: 'れんしゅう' }))
  for (const g of [1, 2, 3, 4, 5, 6]) expect(screen.getByRole('link', { name: `${g}ねん` })).toBeInTheDocument()
  expect(screen.queryByText('じゅんびちゅう')).not.toBeInTheDocument()
})
