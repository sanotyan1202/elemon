import { describe, expect, test } from 'vitest'
import { shouldShowInstallGuide } from '../../src/core/install'

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
const IPHONE_CHROME =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/124.0.0.0 Mobile/15E148 Safari/604.1'
const ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36'

const IPAD_SAFARI =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15'

describe('shouldShowInstallGuide', () => {
  test('iPadOS Safari (Macintosh UA, maxTouchPoints 5) → true', () => {
    expect(shouldShowInstallGuide(IPAD_SAFARI, false, 5)).toBe(true)
  })
  test('Mac デスクトップ (maxTouchPoints 0) → false', () => {
    expect(shouldShowInstallGuide(IPAD_SAFARI, false, 0)).toBe(false)
    expect(shouldShowInstallGuide(IPAD_SAFARI, false)).toBe(false)
  })
  test('iPad の Chrome (Macintosh UA + CriOS) → false', () => {
    expect(shouldShowInstallGuide(IPAD_SAFARI + ' CriOS/124.0.0.0', false, 5)).toBe(false)
  })
  test('iPhone Safari・ホーム画面から起動していない → true', () => {
    expect(shouldShowInstallGuide(IPHONE_SAFARI, false)).toBe(true)
  })
  test('iPhone Safari・standalone → false', () => {
    expect(shouldShowInstallGuide(IPHONE_SAFARI, true)).toBe(false)
  })
  test('iPhone の Chrome (CriOS) → false', () => {
    expect(shouldShowInstallGuide(IPHONE_CHROME, false)).toBe(false)
  })
  test('Android Chrome → false', () => {
    expect(shouldShowInstallGuide(ANDROID_CHROME, false)).toBe(false)
  })
})
