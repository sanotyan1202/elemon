import { useCallback, useSyncExternalStore } from 'react'
import { isStandalone } from '../core/install'

/** Chrome / Edge の beforeinstallprompt（標準の型に まだ ない） */
export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export type InstallPlatform = 'ios' | 'android' | 'other'

let deferred: BeforeInstallPromptEvent | null = null
let installedByEvent = false
/** ブラウザで ひらいて いるが、この たんまつには もう インストール して ある */
let installedApp = false
let version = 0
let started = false
const listeners = new Set<() => void>()

const emit = () => {
  version++
  for (const l of listeners) l()
}

/**
 * beforeinstallprompt を はやめに つかまえて とっておく（main.tsx から よぶ）。
 * preventDefault は しない: Chrome の ミニ インフォバーも そのまま 出す。
 */
export function startInstallCapture(win: Window = window): void {
  if (started) return
  started = true
  win.addEventListener('beforeinstallprompt', (e) => {
    deferred = e as BeforeInstallPromptEvent
    emit()
  })
  win.addEventListener('appinstalled', () => {
    installedByEvent = true
    deferred = null
    emit()
  })
  try {
    win.matchMedia?.('(display-mode: standalone)').addEventListener?.('change', emit)
  } catch {
    // matchMedia が ない ブラウザ
  }
  // Android の Chrome: もう インストール して あるか（manifest の related_applications と あわせて つかう）
  const nav = win.navigator as Navigator & { getInstalledRelatedApps?: () => Promise<unknown[]> }
  nav.getInstalledRelatedApps?.()
    .then((apps) => {
      if (apps.length > 0) {
        installedApp = true
        emit()
      }
    })
    .catch(() => {})
}

/** テスト用: 状態を もとに もどす */
export function resetInstallForTest(): void {
  deferred = null
  installedByEvent = false
  installedApp = false
  emit()
}

/** テスト用: 「もう インストール して ある」に する */
export function setInstalledAppForTest(on: boolean): void {
  installedApp = on
  emit()
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

/** iPhone のホーム画面に追加したアプリとして開いている（Google から戻れないことがある） */
export function isIosStandalone(): boolean {
  if (typeof navigator === 'undefined') return false
  return (navigator as Navigator & { standalone?: boolean }).standalone === true
}

export function isIosUa(ua: string, maxTouchPoints = 0): boolean {
  // iPadOS 13+ の Safari は Macintosh を名乗るので、タッチ対応で 見分ける
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1)
}

export function installPlatform(ua: string, maxTouchPoints = 0): InstallPlatform {
  if (isIosUa(ua, maxTouchPoints)) return 'ios'
  if (/Android/.test(ua)) return 'android'
  return 'other'
}

export interface InstallState {
  /** ブラウザの インストール画面を 出せる */
  canPrompt: boolean
  /** アプリとして ひらいている（ホーム画面の アイコンから） */
  installed: boolean
  /** ブラウザで ひらいているが、もう インストール して ある（いま インストールした ばかりも ふくむ） */
  installedElsewhere: boolean
  platform: InstallPlatform
  /** iOS の Safari 以外（Chrome など） */
  iosOtherBrowser: boolean
  /** iPhone（共有ボタンが 画面の したに ある） */
  iphone: boolean
  /** ブラウザの インストール画面を 出す。出せなければ false */
  prompt(): Promise<boolean>
}

export function useInstall(): InstallState {
  useSyncExternalStore(subscribe, () => version, () => version)
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent
  const touch = typeof navigator === 'undefined' ? 0 : navigator.maxTouchPoints ?? 0
  const platform = installPlatform(ua, touch)
  const prompt = useCallback(async () => {
    const e = deferred
    if (!e) return false
    // prompt() は 1かいしか つかえない
    deferred = null
    emit()
    try {
      await e.prompt()
      const choice = await e.userChoice
      if (choice.outcome === 'accepted') {
        installedByEvent = true
        emit()
      }
    } catch (err) {
      console.warn('install prompt failed', err)
    }
    return true
  }, [])
  return {
    canPrompt: deferred !== null,
    installed: isStandalone(),
    installedElsewhere: !isStandalone() && (installedByEvent || installedApp),
    platform,
    iosOtherBrowser: platform === 'ios' && /CriOS|FxiOS|EdgiOS|OPiOS/.test(ua),
    iphone: /iPhone|iPod/.test(ua),
    prompt,
  }
}
