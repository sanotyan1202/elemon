import type { GradeData } from '../src/core/types'

const k = (char: string, readings: string[], strokeCount: number) => ({
  char,
  grade: 1 as const,
  readings,
  strokeCount,
})

/** 一〜十の10字。三の読みは ['さん','み']。 */
export const grade1Fixture: GradeData = {
  grade: 1,
  kanji: [
    k('一', ['いち', 'ひと'], 1),
    k('二', ['に', 'ふた'], 2),
    k('三', ['さん', 'み'], 3),
    k('四', ['し', 'よん', 'よ'], 5),
    k('五', ['ご', 'いつ'], 4),
    k('六', ['ろく', 'むっ'], 4),
    k('七', ['しち', 'なな'], 2),
    k('八', ['はち', 'や'], 2),
    k('九', ['きゅう', 'ここの'], 2),
    k('十', ['じゅう', 'とお'], 2),
  ],
  examples: [
    { id: '1-一-1', char: '一', targetReading: 'ひと', segments: [{ t: '一', r: 'ひと', target: true }, { t: 'つたべる' }] },
    { id: '1-二-1', char: '二', targetReading: 'ふた', segments: [{ t: '二', r: 'ふた', target: true }, { t: 'つのりんご' }] },
    { id: '1-三-1', char: '三', targetReading: 'さん', segments: [{ t: '三', r: 'さん', target: true }, { t: 'にんであそぶ' }] },
    { id: '1-四-1', char: '四', targetReading: 'よん', segments: [{ t: '四', r: 'よん', target: true }, { t: 'ひきのねこ' }] },
    { id: '1-五-1', char: '五', targetReading: 'いつ', segments: [{ t: '五', r: 'いつ', target: true }, { t: 'つのみかん' }] },
    { id: '1-六-1', char: '六', targetReading: 'ろく', segments: [{ t: '六', r: 'ろく', target: true }, { t: 'にんでいく' }] },
    { id: '1-七-1', char: '七', targetReading: 'なな', segments: [{ t: '七', r: 'なな', target: true }, { t: 'つのうみ' }] },
    { id: '1-八-1', char: '八', targetReading: 'はち', segments: [{ t: '八', r: 'はち', target: true }, { t: 'ひきのいぬ' }] },
    { id: '1-九-1', char: '九', targetReading: 'きゅう', segments: [{ t: '九', r: 'きゅう', target: true }, { t: 'じゅうにんいる' }] },
    { id: '1-十-1', char: '十', targetReading: 'とお', segments: [{ t: '十', r: 'とお', target: true }, { t: 'かぞえる' }] },
  ],
}

/** 一・二・三だけの3字。 */
export const tinyFixture: GradeData = {
  grade: 1,
  kanji: grade1Fixture.kanji.slice(0, 3),
  examples: grade1Fixture.examples.slice(0, 3),
}
