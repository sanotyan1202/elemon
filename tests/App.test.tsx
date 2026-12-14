import { render, screen } from '@testing-library/react'
import { beforeEach, expect, test } from 'vitest'
import App from '../src/App'
import { seededRng } from '../src/core/random'
import { openStore } from '../src/storage/db'
import { grade1Fixture } from './fixtures'

beforeEach(() => {
  window.location.hash = '#/'
})

test('ホーム画面に れんしゅう と しょうテスト と きろく が出る', async () => {
  const store = await openStore('test-app-' + Math.random())
  render(<App context={{ store, loadGrade: async () => grade1Fixture, gradeMap: {}, rng: seededRng(1) }} />)
  expect(screen.getByRole('link', { name: 'れんしゅう' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'しょうテスト' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'きろく' })).toBeInTheDocument()
})