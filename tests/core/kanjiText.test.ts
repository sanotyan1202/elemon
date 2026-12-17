import { describe, expect, it } from 'vitest'
import {
  annotationsOf,
  clearedBossGrades,
  kanjify,
  learnedKanji,
  NO_KANJI,
  plainText,
  readingFits,
} from '../../src/core/kanjiText'
import type { GradeStages } from '../../src/core/stages'
import type { StageProgress } from '../../src/storage/db'

const set = (s: string) => new Set([...s])

describe('kanjify', () => {
  it('shows a word in kanji when every kanji in it is learned, with no furigana', () => {
    expect(kanjify('{本当|ほんとう}に {読み|よみ}？', set('本当読'))).toBe('本当に 読み？')
  })

  it('shows hiragana for a word with any unlearned kanji (no mixed writing)', () => {
    expect(kanjify('{本当|ほんとう}に', set('本'))).toBe('ほんとうに')
    expect(kanjify('{進化|しんか}', set('化'))).toBe('しんか')
  })

  it('judges each word on its own', () => {
    expect(kanjify('{三|さん}{年生|ねんせい}', set('三'))).toBe('三ねんせい')
  })

  it('with nothing learned it is the plain hiragana text', () => {
    const t = 'ステージを ぜんぶ {クリア|クリア}… {読み|よみ}'
    expect(kanjify(t, NO_KANJI)).toBe(plainText(t))
    expect(plainText('{本当|ほんとう}に {読み|よみ}？')).toBe('ほんとうに よみ？')
    expect(plainText('ふつうの 文')).toBe('ふつうの 文')
  })

  it('々 follows the kanji before it', () => {
    expect(kanjify('{人々|ひとびと}', set('人'))).toBe('人々')
    expect(kanjify('{人々|ひとびと}', NO_KANJI)).toBe('ひとびと')
  })
})

describe('annotationsOf', () => {
  it('lists the marked words', () => {
    expect(annotationsOf('{本当|ほんとう}に {読み|よみ}')).toEqual([
      { surface: '本当', reading: 'ほんとう' },
      { surface: '読み', reading: 'よみ' },
    ])
  })
})

describe('learned kanji', () => {
  const gradeMap = { 一: 1, 右: 1, 引: 2, 悪: 3 } as const
  it('is the kanji of the grades whose boss was beaten', () => {
    expect(learnedKanji(gradeMap, [])).toEqual(new Set())
    expect(learnedKanji(gradeMap, [1])).toEqual(new Set(['一', '右']))
    expect(learnedKanji(gradeMap, [1, 2])).toEqual(new Set(['一', '右', '引']))
  })

  it('cleared boss grades come from the stage progress', () => {
    const stages: GradeStages[] = [
      { grade: 1, bossId: 'g1-boss', stages: [] },
      { grade: 2, bossId: 'g2-boss', stages: [] },
    ]
    const p = (id: string, clearedAt: number | null): StageProgress =>
      ({ id, bestRead: 0, bestWrite: 0, bestPractice: 0, bossBest: 0, clearedAt }) as StageProgress
    expect(clearedBossGrades(stages, [])).toEqual([])
    expect(clearedBossGrades(stages, [p('g1-boss', null), p('g1-01', 5)])).toEqual([])
    expect(clearedBossGrades(stages, [p('g1-boss', 5)])).toEqual([1])
    expect(clearedBossGrades(stages, [p('g2-boss', 5), p('g1-boss', 3)])).toEqual([1, 2])
  })
})

describe('readingFits (school readings only)', () => {
  const readings: Record<string, string[]> = {
    本: ['ほん', 'もと'],
    当: ['とう', 'あ.たる', 'あ.てる'],
    読: ['どく', 'とく', 'とう', 'よ.む'],
    学: ['がく', 'まな.ぶ'],
    校: ['こう'],
    人: ['じん', 'にん', 'ひと'],
    一: ['いち', 'ひと', 'ひと.つ'],
    回: ['かい', 'まわ.る', 'まわ.す'],
    色: ['しょく', 'しき', 'いろ'],
    分: ['ぶん', 'ふん', 'ぶ', 'わ.ける', 'わ.かれる', 'わ.かる', 'わ.かつ'],
  }
  const fits = (s: string, r: string) => readingFits(s, r, readings)
  it('accepts on / kun readings with okurigana', () => {
    expect(fits('本当', 'ほんとう')).toBe(true)
    expect(fits('読み', 'よみ')).toBe(true)
    expect(fits('学校', 'がっこう')).toBe(true) // 促音
    expect(fits('人々', 'ひとびと')).toBe(true) // 連濁
    expect(fits('一回', 'いっかい')).toBe(true)
    expect(fits('三分', 'さんぷん')).toBe(false) // 三 は 表に ない
    expect(fits('色', 'いろ')).toBe(true)
  })
  it('rejects readings that are not school readings', () => {
    expect(fits('本当', 'ほんま')).toBe(false)
    expect(fits('読み', 'よむ')).toBe(false)
    expect(fits('色', 'いろいろ')).toBe(false)
    expect(fits('人', 'と')).toBe(false)
  })
})
