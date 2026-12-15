import type { QuestionType } from '../core/types'

/** 子どもに見せる よびかた。ここだけ変えれば、画面ぜんぶの よびかたが変わる */
export const LABELS = {
  /** 前の ステージの よみの バトル（きろくの 古い行だけ） */
  read: 'よみバトル',
  /** 前の ステージの かきの バトル（きろくの 古い行だけ） */
  write: 'かきバトル',
  /** ステージの バトル（よみと かきが まざる） */
  battle: 'バトル',
} as const

/** 学年の よびかた: 「ワールド1（1ねんせい）」 */
export const worldName = (grade: number): string => `ワールド${grade}（${grade}ねんせい）`

/** 前の よみ・かき の バトルの よびかた（きろくの 古い行） */
export const battleName = (t: QuestionType): string => (t === 'read' ? LABELS.read : LABELS.write)

/** バトルの 問題の 種類（いまの 問題が よみか かきか） */
export const questionKindName = (t: QuestionType): string => (t === 'read' ? 'よみ' : 'かき')
