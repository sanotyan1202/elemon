import type { QuestionType } from '../core/types'

/** 子どもに見せる よびかた。ここだけ変えれば、画面ぜんぶの よびかたが変わる */
export const LABELS = {
  /** ステージの なぞり（中では practice） */
  practice: 'じゅんび',
  /** ステージの よみの テスト */
  read: 'よみバトル',
  /** ステージの かきの テスト */
  write: 'かきバトル',
  /** よみ・かき の まとめた よびかた */
  battle: 'バトル',
} as const

/** よみ・かき の テストの よびかた */
export const battleName = (t: QuestionType): string => (t === 'read' ? LABELS.read : LABELS.write)
