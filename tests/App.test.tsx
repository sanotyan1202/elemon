import { render, screen } from '@testing-library/react'
import { beforeEach, expect, test } from 'vitest'
import App from '../src/App'
import { openStore } from '../src/storage/db'
import { makeTestContext, settled, withMonster } from './ui/testContext'

beforeEach(() => {
  window.location.hash = '#/'
})

test('ホーム画面に ステージ・ずかん・モンスター・きろく が出て、がくねんテスト・じゆうれんしゅう は出ない', async () => {
  const store = await withMonster(await openStore('test-app-' + Math.random()))
  render(<App context={makeTestContext(store)} />)
  await settled()
  for (const name of ['ステージ', 'ずかん', 'モンスター', 'きろく']) {
    expect(screen.getByRole('link', { name })).toBeInTheDocument()
  }
  expect(screen.queryByRole('link', { name: 'じゆうれんしゅう' })).not.toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'がくねんテスト' })).not.toBeInTheDocument()
})
