import type { Example, Grade, GradeMap } from './types'

export type DisplayPart = { text: string; kind: 'plain' | 'target' | 'blank' }

const KANJI = /[\u4e00-\u9fff々]/g

function hasKanjiAboveGrade(text: string, grade: Grade, gradeOf: GradeMap): boolean {
  for (const ch of text.match(KANJI) ?? []) {
    const g = gradeOf[ch]
    if (g === undefined || g > grade) return true
  }
  return false
}

export function toDisplayParts(
  ex: Example,
  mode: 'read' | 'write',
  grade: Grade,
  gradeOf: GradeMap,
): DisplayPart[] {
  const okuri = ex.okurigana ?? ''
  const targetIndex = ex.segments.findIndex((s) => s.target)
  return ex.segments.map((seg, i): DisplayPart => {
    if (seg.target) {
      return mode === 'write'
        ? { text: `（${seg.r ?? ex.targetReading}）`, kind: 'blank' }
        : { text: seg.t + okuri, kind: 'target' }
    }
    if (mode === 'read' && okuri && i === targetIndex + 1 && seg.t.startsWith(okuri)) {
      return { text: seg.t.slice(okuri.length), kind: 'plain' }
    }
    if (seg.r !== undefined && hasKanjiAboveGrade(seg.t, grade, gradeOf)) {
      return { text: seg.r, kind: 'plain' }
    }
    return { text: seg.t, kind: 'plain' }
  })
}
