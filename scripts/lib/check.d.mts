export interface Finding {
  id: string
  rule: string
  detail: string
}
export interface MasterKanji {
  char: string
  grade: number
  strokeCount: number
  readings: string[]
}
export function canFormReading(
  reading: string,
  targetReading: string,
  okurigana?: string,
  allowSoundChange?: boolean,
): boolean
export function checkData(input: { master: MasterKanji[]; grade: number; examples: unknown[]; exclude?: Record<string, string[]>; otherExamples?: unknown[] }): {
  errors: Finding[]
  reviews: Finding[]
}
export function formatReport(result: { errors: Finding[]; reviews: Finding[] }): string
