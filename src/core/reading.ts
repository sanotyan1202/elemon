import type { Example } from './types'

/** 読み問題の正解（読み全体）。例: 上がる → 「あがる」 */
export function answerReading(ex: Example): string {
  return ex.targetReading + (ex.okurigana ?? '')
}

/** マスターの読み「あ.がる」から '.' を除いた形「あがる」 */
export function plainReading(r: string): string {
  return r.replaceAll('.', '')
}

/** 表示用: 「あ.がる」→「あ（がる）」。送り仮名なしはそのまま */
export function displayReading(r: string): string {
  const i = r.indexOf('.')
  if (i < 0) return r
  return `${r.slice(0, i)}（${r.slice(i + 1).replaceAll('.', '')}）`
}
