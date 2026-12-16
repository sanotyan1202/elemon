import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App, { resetRealServicesForTest } from '../../src/App'
import { loginEnabled } from '../../src/sync/loginFlag'
import * as supabase from '../../src/sync/supabase'
import { PrivacyPolicy, Terms } from '../../src/ui/screens/Policy'
import { openParentArea } from './gateHelper'

// 本物の App を 動かすため、データの 読みこみ（fetch）だけ テストの データに さしかえる
vi.mock('../../src/core/data', async (orig) => {
  const { grade1Fixture } = await import('../fixtures')
  return {
    ...(await orig<typeof import('../../src/core/data')>()),
    loadGradeMap: async () => ({}),
    loadAvailableGrades: async () => [1],
    loadGradeData: async () => grade1Fixture,
  }
})
vi.mock('../../src/core/art', async (orig) => {
  const { artFixture } = await import('./testContext')
  return { ...(await orig<typeof import('../../src/core/art')>()), loadArtManifest: async () => artFixture }
})
vi.mock('../../src/core/stages', async (orig) => {
  const { stagesFixture } = await import('./testContext')
  return { ...(await orig<typeof import('../../src/core/stages')>()), loadStages: async () => stagesFixture }
})
vi.mock('../../src/ui/fonts', async (orig) => ({ ...(await orig<typeof import('../../src/ui/fonts')>()), preloadFonts: async () => {} }))
vi.mock('../../src/sync/supabase', async (orig) => {
  const actual = await orig<typeof import('../../src/sync/supabase')>()
  return { ...actual, createSupabaseServices: vi.fn(actual.createSupabaseServices) }
})

describe('loginEnabled', () => {
  it('is on unless VITE_ENABLE_LOGIN says off', () => {
    expect(loginEnabled({})).toBe(true)
    expect(loginEnabled({ VITE_ENABLE_LOGIN: 'true' })).toBe(true)
    expect(loginEnabled({ VITE_ENABLE_LOGIN: 'false' })).toBe(false)
    expect(loginEnabled({ VITE_ENABLE_LOGIN: ' OFF ' })).toBe(false)
    expect(loginEnabled({ VITE_ENABLE_LOGIN: '0' })).toBe(false)
  })
})

describe('VITE_ENABLE_LOGIN=false (Play build)', () => {
  beforeEach(() => {
    window.location.hash = '#/'
    vi.stubEnv('VITE_ENABLE_LOGIN', 'false')
    // Supabase の 設定が あっても つながない
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co')
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'sb_publishable_x')
    resetRealServicesForTest()
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
    resetRealServicesForTest()
  })

  it('plays as a guest with no login UI and never creates the Supabase client or calls the network', async () => {
    const create = vi.mocked(supabase.createSupabaseServices)
    create.mockClear()
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const user = userEvent.setup()
    render(<App />)
    await waitFor(() => expect(window.location.hash).toBe('#/choose'), { timeout: 4000 })
    expect(screen.queryByRole('heading', { name: 'せってい が たりないよ' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Googleで ログイン' })).not.toBeInTheDocument()

    await user.click(await screen.findByRole('button', { name: 'seiryu' }))
    await new Promise((r) => setTimeout(r, 450))
    await user.click(screen.getByRole('button', { name: 'きめる' }))
    expect(await screen.findByRole('link', { name: 'ステージ' })).toBeInTheDocument()

    window.location.hash = '#/settings'
    await openParentArea(user)
    expect(screen.getByText(/この たんまつだけに ほぞん されています/)).toBeInTheDocument()
    expect(screen.queryByText(/ログインすると サーバーに のこせます/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Googleで ログイン' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'ログアウト' })).not.toBeInTheDocument()
    expect(screen.queryByText(/おうちの ひとに 『データの ほぞん』/)).not.toBeInTheDocument()

    expect(create).not.toHaveBeenCalled()
    expect(fetchSpy.mock.calls.map((c) => String(c[0]))).not.toContainEqual(expect.stringContaining('supabase'))
  })

  it('the privacy policy and terms do not mention a server login', () => {
    render(
      <MemoryRouter>
        <PrivacyPolicy />
        <Terms />
      </MemoryRouter>,
    )
    expect(screen.getAllByText(/だけに ほぞんします。サーバーには おくりません/).length).toBeGreaterThan(0)
    expect(screen.queryByText(/Supabase/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Google アカウントで ログイン/)).not.toBeInTheDocument()
  })
})
