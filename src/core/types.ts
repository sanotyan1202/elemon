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
}
/** readings: 小学校で習う読み（ひらがな。音読みもひらがな） */
export interface KanjiEntry {
  char: string
  grade: Grade
  readings: string[]
  strokeCount: number
}
export interface GradeData {
  grade: Grade
  kanji: KanjiEntry[]
  examples: Example[]
}
export type GradeMap = Record<string, Grade>

export const questionId = (exampleId: string, type: QuestionType) => `${exampleId}:${type}`