import { render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import App from '../../src/App'

afterEach(() => vi.unstubAllEnvs())

test('without the Supabase settings the app says so instead of crashing', () => {
  vi.stubEnv('VITE_SUPABASE_URL', '')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', '')
  render(<App />)
  expect(screen.getByRole('heading', { name: 'せってい が たりないよ' })).toBeInTheDocument()
})
