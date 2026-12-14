import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import App from '../src/App'

test('ホーム画面に れんしゅう と しょうテスト が出る', () => {
  render(<App />)
  expect(screen.getByRole('link', { name: 'れんしゅう' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'しょうテスト' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'きろく' })).toBeInTheDocument()
})
