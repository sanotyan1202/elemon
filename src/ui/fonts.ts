/** アプリの フォント（styles.css の --font と おなじ なまえ） */
export const FONT_FAMILY = 'M PLUS Rounded 1c'

/** 読み込みの あいだ まつ ながさの 上限（ms）。こえたら ふつうの フォントで はじめる */
const FONT_WAIT_MS = 1500

/**
 * よく つかう 文字（かな）の フォントを 先に 読んでおく。
 * 画面が 出てから フォントが かわって ずれるのを ふせぐ。読めなくても 上限で すすむ
 */
export function preloadFonts(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts?.load) return Promise.resolve()
  const sample = 'あいうアイウ0123エレモン'
  const loads = ['500', '800'].map((w) => document.fonts.load(`${w} 1em "${FONT_FAMILY}"`, sample).catch(() => []))
  const timeout = new Promise<void>((r) => setTimeout(r, FONT_WAIT_MS))
  return Promise.race([Promise.all(loads).then(() => undefined), timeout])
}
