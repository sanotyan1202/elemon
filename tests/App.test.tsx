import { render, screen } from '@testing-library/react'
import { beforeEach, expect, test } from 'vitest'
import App from '../src/App'
import { openStore } from '../src/storage/db'
import { makeTestContext, settled, withMonster } from './ui/testContext'

beforeEach(() => {
  window.location.hash = '#/'
})

test('ホーム画面に じゆうれんしゅう と がくねんテスト と きろく が出る', async () => {
  const store = await withMonster(await openStore('test-app-' + Math.random()))
  render(<App context={makeTestContext(store)} />)
  await settled()
  expect(screen.getByRole('link', { name: 'じゆうれんしゅう' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'がくねんテスト' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'きろく' })).toBeInTheDocument()
})
