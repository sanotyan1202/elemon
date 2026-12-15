import type { Example } from './types'

/** 読み問題の正解（漢字部分のみ・送り仮名は含めない）。例: 休める → 「やす」 */
export function answerReading(ex: Example): string {
  return ex.targetReading
}

/** マスターの読み「あ.がる」から '.' 以降（送り仮名）を除いた漢字部分「あ」。音読みはそのまま */
export function stemReading(r: string): string {
  const i = r.indexOf('.')
  return i < 0 ? r : r.slice(0, i)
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
