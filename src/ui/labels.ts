import type { QuestionType } from '../core/types'

/**
 * 子どもに見せる よびかた。ここだけ変えれば、画面ぜんぶの よびかたが変わる。
 * 文は 印つき（`{漢字|よみ}`。core/kanjiText）。画面では useKanjiText() の t() を とおして 出す
 */
export const LABELS = {
  /** 前の ステージの よみの バトル（きろくの 古い行だけ） */
  read: '{読|よ}みバトル',
  /** 前の ステージの かきの バトル（きろくの 古い行だけ） */
  write: '{書|か}きバトル',
  /** ステージの バトル（よみと かきが まざる） */
  battle: 'バトル',
} as const

/** 学年の よびかた: 「ワールド1（10きゅう）」。漢字検定の 級（1年=10級 … 6年=5級） */
export const worldName = (grade: number): string => `ワールド${grade}（${11 - grade}{級|きゅう}）`

/** 前の よみ・かき の バトルの よびかた（きろくの 古い行） */
export const battleName = (t: QuestionType): string => (t === 'read' ? LABELS.read : LABELS.write)

/** バトルの 問題の 種類（いまの 問題が よみか かきか） */
export const questionKindName = (t: QuestionType): string => (t === 'read' ? '{読|よ}み' : '{書|か}き')
