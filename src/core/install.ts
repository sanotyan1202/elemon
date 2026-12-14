/** iPhone/iPad の Safari で、ホーム画面から起動していないときだけ true。 */
export function shouldShowInstallGuide(ua: string, standalone: boolean, maxTouchPoints = 0): boolean {
  if (standalone) return false
  // iPadOS 13+ の Safari は Macintosh を名乗るので、タッチ対応(maxTouchPoints > 1)で見分ける
  const isIos = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1)
  if (!isIos) return false
  // iOS の Chrome/Firefox/Edge などは「ホーム画面に追加」の手順が異なるので対象外
  const isOtherBrowser = /CriOS|FxiOS|EdgiOS|OPiOS/.test(ua)
  return !isOtherBrowser
}

/** ホーム画面から起動しているか（iOS は navigator.standalone、その他は display-mode）。 */
export function isStandalone(): boolean {
  try {
    const mq = typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches
    return mq || (navigator as unknown as { standalone?: boolean }).standalone === true
  } catch {
    return false
  }
}

const DISMISS_KEY = 'kanzy.installGuideDismissed'

export function isInstallGuideDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISS_KEY) === '1'
  } catch {
    return false
  }
}

export function dismissInstallGuide(): void {
  try {
    localStorage.setItem(DISMISS_KEY, '1')
  } catch {
    // 保存できなくても動作には影響しない
  }
}
