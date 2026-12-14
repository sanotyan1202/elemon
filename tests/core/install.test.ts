import { describe, expect, test } from 'vitest'
import { shouldShowInstallGuide } from '../../src/core/install'

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
const IPHONE_CHROME =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/124.0.0.0 Mobile/15E148 Safari/604.1'
const ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36'

describe('shouldShowInstallGuide', () => {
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
