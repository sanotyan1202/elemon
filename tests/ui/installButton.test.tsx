import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest'
import InstallButton from '../../src/ui/InstallButton'
import { MemoryRouter } from 'react-router-dom'
import { AppContext, type AppContextValue } from '../../src/ui/AppContext'
import { installPlatform, resetInstallForTest, setInstalledAppForTest, startInstallCapture } from '../../src/ui/install'
import InstallPage from '../../src/ui/screens/InstallPage'

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
const IPHONE_CHROME =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/124.0.6367.88 Mobile/15E148 Safari/604.1'
const ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36'

const NAME = 'インストール'

function setUa(ua: string) {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua)
}

function setStandalone(on: boolean) {
  window.matchMedia = ((q: string) => ({
    matches: on && q.includes('standalone'),
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia
}

function firePrompt() {
  const e = new Event('beforeinstallprompt') as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
  const prompt = vi.fn(async () => {})
  e.prompt = prompt
  e.userChoice = Promise.resolve({ outcome: 'dismissed' })
  act(() => {
    window.dispatchEvent(e)
  })
  return prompt
}

describe('InstallButton', () => {
  beforeAll(() => startInstallCapture(window))
  afterEach(() => {
    vi.restoreAllMocks()
    act(() => resetInstallForTest())
  })

  test('アプリとして ひらいて いれば 出さない', () => {
    setStandalone(true)
    setUa(ANDROID_CHROME)
    firePrompt()
    render(<InstallButton />)
    expect(screen.queryByRole('button', { name: NAME })).not.toBeInTheDocument()
  })

  test('appinstalled で きえる', () => {
    setStandalone(false)
    setUa(ANDROID_CHROME)
    render(<InstallButton />)
    expect(screen.getByRole('button', { name: NAME })).toBeInTheDocument()
    act(() => {
      window.dispatchEvent(new Event('appinstalled'))
    })
    expect(screen.queryByRole('button', { name: NAME })).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('インストール ずみだよ')
  })

  test('ブラウザで ひらいて いても、もう インストール して あれば ボタンの かわりに あんない', () => {
    setStandalone(false)
    setUa(ANDROID_CHROME)
    act(() => setInstalledAppForTest(true))
    render(<InstallButton />)
    expect(screen.queryByRole('button', { name: NAME })).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('ホームがめんの アイコンから ひらいてね')
  })

  test('インストール ページ（#/install）は ログイン なしで ひらけて、ボタンが ある', () => {
    setStandalone(false)
    setUa(ANDROID_CHROME)
    render(
      <AppContext.Provider value={{ art: { titleBg: null } } as unknown as AppContextValue}>
        <MemoryRouter initialEntries={['/install']}>
          <InstallPage />
        </MemoryRouter>
      </AppContext.Provider>,
    )
    expect(screen.getByRole('heading', { name: 'エレメンタリーモンスターズ' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'アプリを インストール' })).toBeInTheDocument()
  })

  test('インストール ページを アプリで ひらいたら「あそぶ」', () => {
    setStandalone(true)
    render(
      <AppContext.Provider value={{ art: { titleBg: null } } as unknown as AppContextValue}>
        <MemoryRouter initialEntries={['/install']}>
          <InstallPage />
        </MemoryRouter>
      </AppContext.Provider>,
    )
    expect(screen.getByRole('link', { name: 'あそぶ' })).toBeInTheDocument()
  })

  test('beforeinstallprompt を つかまえて いれば、おすと prompt() する（preventDefault は しない）', async () => {
    setStandalone(false)
    setUa(ANDROID_CHROME)
    const spy = vi.spyOn(Event.prototype, 'preventDefault')
    const prompt = firePrompt()
    expect(spy).not.toHaveBeenCalled()
    render(<InstallButton />)
    await userEvent.click(screen.getByRole('button', { name: NAME }))
    expect(prompt).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  test('iPhone Safari では てじゅんを 見せる', async () => {
    setStandalone(false)
    setUa(IPHONE_SAFARI)
    render(<InstallButton />)
    await userEvent.click(screen.getByRole('button', { name: NAME }))
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('したの きょうゆうボタン')
    expect(dialog).toHaveTextContent('ホームがめんに ついか')
    await userEvent.click(screen.getByRole('button', { name: 'とじる' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  test('iPhone の Chrome では Safari で ひらくように いう', async () => {
    setStandalone(false)
    setUa(IPHONE_CHROME)
    render(<InstallButton />)
    await userEvent.click(screen.getByRole('button', { name: NAME }))
    expect(screen.getByRole('dialog')).toHaveTextContent('Safari')
  })

  test('prompt が まだ ない ブラウザでは メニューからの てじゅん', async () => {
    setStandalone(false)
    setUa(ANDROID_CHROME)
    render(<InstallButton />)
    await userEvent.click(screen.getByRole('button', { name: NAME }))
    expect(screen.getByRole('dialog')).toHaveTextContent('ブラウザの メニュー')
  })

  test('installPlatform', () => {
    expect(installPlatform(IPHONE_SAFARI)).toBe('ios')
    expect(installPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', 5)).toBe('ios')
    expect(installPlatform(ANDROID_CHROME)).toBe('android')
    expect(installPlatform('Mozilla/5.0 (Windows NT 10.0) Firefox/130.0')).toBe('other')
  })
})
