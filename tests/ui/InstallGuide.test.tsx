import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, test } from 'vitest'
import InstallGuide from '../../src/ui/InstallGuide'

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
const IPAD_SAFARI =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15'
const ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36'

describe('InstallGuide', () => {
  beforeEach(() => localStorage.clear())

  test('iPhone Safari では表示され、閉じると消えて保存される', async () => {
    const { unmount } = render(<InstallGuide ua={IPHONE_SAFARI} standalone={false} />)
    expect(screen.getByText(/ホーム画面に追加/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'とじる' }))
    expect(screen.queryByText(/ホーム画面に追加/)).not.toBeInTheDocument()
    unmount()
    render(<InstallGuide ua={IPHONE_SAFARI} standalone={false} />)
    expect(screen.queryByText(/ホーム画面に追加/)).not.toBeInTheDocument()
  })

  test('iPhone は「したの」、iPad は「うえの」共有ボタンと案内する', () => {
    const iphone = render(<InstallGuide ua={IPHONE_SAFARI} standalone={false} maxTouchPoints={5} />)
    expect(screen.getByText(/^したの 共有ボタン（□↑）→『ホーム画面に追加』を おしてね。きろくが きえにくく なるよ$/)).toBeInTheDocument()
    iphone.unmount()
    render(<InstallGuide ua={IPAD_SAFARI} standalone={false} maxTouchPoints={5} />)
    expect(screen.getByText(/^うえの 共有ボタン（□↑）→『ホーム画面に追加』を おしてね。きろくが きえにくく なるよ$/)).toBeInTheDocument()
  })

  test('Mac デスクトップでは表示されない', () => {
    const { container } = render(<InstallGuide ua={IPAD_SAFARI} standalone={false} maxTouchPoints={0} />)
    expect(container).toBeEmptyDOMElement()
  })

  test('standalone や Android では表示されない', () => {
    const { container } = render(<InstallGuide ua={ANDROID_CHROME} standalone={false} />)
    expect(container).toBeEmptyDOMElement()
    const r2 = render(<InstallGuide ua={IPHONE_SAFARI} standalone={true} />)
    expect(r2.container).toBeEmptyDOMElement()
  })
})
