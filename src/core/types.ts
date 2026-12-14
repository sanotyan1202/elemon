export type Grade = 1 | 2 | 3 | 4 | 5 | 6
export type QuestionType = 'read' | 'write'
/** r: 漢字を含む部分の読み（ひらがな） */
export interface Segment {
  t: string
  r?: string
  target?: true
}
/** targetReading: 対象の漢字1字の、この例文中での読み */
export interface Example {
  id: string
  char: string
  segments: Segment[]
  targetReading: string
  /** 送り仮名つきの読みのとき、target の後ろに続く送り仮名（例: 上がった → 'がった'） */
  okurigana?: string
  /** 促音・連濁・半濁音など、読みの音の変化を許す */
  allowSoundChange?: true
}
/** readings: 小学校で習う読み（ひらがな。音読みもひらがな） */
export interface KanjiEntry {
  char: string
  grade: Grade
  readings: string[]
  /** クイズには出さないが、練習の一覧には見せる読み（data/source/quiz-exclude.json） */
  extraReadings?: string[]
  strokeCount: number
}
export interface GradeData {
  grade: Grade
  kanji: KanjiEntry[]
  examples: Example[]
}
export type GradeMap = Record<string, Grade>

export const questionId = (exampleId: string, type: QuestionType) => `${exampleId}:${type}`
