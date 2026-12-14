import { describe, expect, it } from 'vitest'
import { canFormReading, checkData } from '../../scripts/lib/check.mjs'
import { readFileSync } from 'node:fs'
import { buildGradeData, mergeAvailable } from '../../scripts/build-grades.mjs'
import { JUKUJIKUN } from '../../scripts/lib/jukujikun.mjs'

type Seg = { t: string; r?: string; target?: true }
type Ex = {
  id: string
  char: string
  segments: Seg[]
  targetReading: string
  okurigana?: string
  allowSoundChange?: true
}

const k = (char: string, grade: number, readings: string[]) => ({ char, grade, strokeCount: 1, readings })

const master = [
  k('一', 1, ['いち', 'ひと']),
  k('人', 1, ['じん', 'ひと']),
  k('上', 1, ['じょう', 'あ.がる']),
  k('日', 1, ['にち', 'ひ']),
  k('校', 2, ['こう']),
  k('学', 2, ['がく']),
  k('先', 3, ['せん']),
]

const T = (t: string, r: string): Seg => ({ t, r, target: true })

const baseExamples = (): Ex[] => [
  { id: '1-一-1', char: '一', targetReading: 'いち', segments: [T('一', 'いち'), { t: 'ばんになった' }] },
  { id: '1-一-2', char: '一', targetReading: 'ひと', segments: [T('一', 'ひと'), { t: 'つたべる' }] },
  { id: '1-人-1', char: '人', targetReading: 'じん', segments: [T('人', 'じん'), { t: 'ぶつがでる' }] },
  { id: '1-人-2', char: '人', targetReading: 'ひと', segments: [T('人', 'ひと'), { t: 'がいる' }] },
  { id: '1-上-1', char: '上', targetReading: 'じょう', segments: [T('上', 'じょう'), { t: 'ずになる' }] },
  {
    id: '1-上-2',
    char: '上',
    targetReading: 'あ',
    okurigana: 'がった',
    segments: [T('上', 'あ'), { t: 'がった' }],
  },
  { id: '1-日-1', char: '日', targetReading: 'にち', segments: [T('日', 'にち'), { t: 'ようびだ' }] },
  { id: '1-日-2', char: '日', targetReading: 'ひ', segments: [T('日', 'ひ'), { t: 'がのぼる' }] },
]

const run = (examples: Ex[], extraMaster: ReturnType<typeof k>[] = []) =>
  checkData({ master: [...master, ...extraMaster], grade: 1, examples })

const rules = (list: { id: string; rule: string; detail: string }[], rule: string) => list.filter((x) => x.rule === rule)

describe('checkData: a clean set', () => {
  it('has no errors', () => {
    const { errors } = run(baseExamples())
    expect(errors).toEqual([])
  })
  it('flags the 同音 of a shared reading as REVIEW only', () => {
    const { reviews } = run(baseExamples())
    const homo = rules(reviews, 'homophone')
    expect(homo.map((x) => x.id).sort()).toEqual(['1-一-2', '1-人-2'])
    expect(homo.find((x) => x.id === '1-一-2')?.detail).toBe('同音: 人')
  })
})

describe('checkData: okurigana-not-dictionary', () => {
  it('REVIEW when the example okurigana differs from the master okurigana', () => {
    const { reviews, errors } = run(baseExamples())
    expect(rules(errors, 'okurigana-mismatch')).toEqual([])
    expect(rules(reviews, 'okurigana-not-dictionary').map((x) => x.id)).toEqual(['1-上-2'])
  })
  it('no review when the okurigana is the dictionary form', () => {
    const ex = baseExamples()
    ex[5].okurigana = 'がる'
    ex[5].segments = [T('上', 'あ'), { t: 'がる' }]
    expect(rules(run(ex).reviews, 'okurigana-not-dictionary')).toEqual([])
  })
  it('no review for readings without okurigana', () => {
    const ex = baseExamples().filter((e) => e.id !== '1-上-2')
    expect(rules(run(ex).reviews, 'okurigana-not-dictionary')).toEqual([])
  })
})

describe('checkData: errors', () => {
  it('char not in the grade', () => {
    const ex = baseExamples()
    ex.push({ id: '1-校-1', char: '校', targetReading: 'こう', segments: [T('校', 'こう')] })
    const { errors } = run(ex)
    expect(rules(errors, 'char-not-in-grade').map((x) => x.id)).toEqual(['1-校-1'])
  })

  it('duplicate id', () => {
    const ex = baseExamples()
    ex[1].id = ex[0].id
    expect(rules(run(ex).errors, 'duplicate-id')).toHaveLength(1)
  })

  it('target segment count and length', () => {
    const none = baseExamples()
    none[0].segments = [{ t: '一', r: 'いち' }, { t: 'ばん' }]
    expect(rules(run(none).errors, 'target-segment').map((x) => x.id)).toEqual(['1-一-1'])

    const two = baseExamples()
    two[0].segments = [T('一', 'いち'), T('一', 'いち')]
    expect(rules(run(two).errors, 'target-segment').map((x) => x.id)).toEqual(['1-一-1'])

    const long = baseExamples()
    long[0].segments = [{ t: '一人', r: 'いち', target: true }]
    expect(rules(run(long).errors, 'target-segment').map((x) => x.id)).toEqual(['1-一-1'])
  })

  it('target r differs from targetReading', () => {
    const ex = baseExamples()
    ex[0].segments = [T('一', 'いっ'), { t: 'ばん' }]
    expect(rules(run(ex).errors, 'target-reading-mismatch').map((x) => x.id)).toEqual(['1-一-1'])
  })

  it('reading cannot be formed from the kanji readings', () => {
    const ex = baseExamples()
    ex[0].targetReading = 'いお'
    ex[0].segments = [T('一', 'いお'), { t: 'ばん' }]
    expect(rules(run(ex).errors, 'reading-not-in-kanji').map((x) => x.id)).toEqual(['1-一-1'])
  })

  it('okurigana reading needs okurigana; wrong okurigana is rejected', () => {
    const none = baseExamples()
    delete none[5].okurigana
    expect(rules(run(none).errors, 'reading-not-in-kanji').map((x) => x.id)).toEqual(['1-上-2'])
    const wrong = baseExamples()
    wrong[5].okurigana = 'げた'
    expect(rules(run(wrong).errors, 'reading-not-in-kanji').map((x) => x.id)).toEqual(['1-上-2'])
  })

  it('sound change only with allowSoundChange', () => {
    const ex = baseExamples()
    ex.push({ id: '1-日-3', char: '日', targetReading: 'にっ', segments: [T('日', 'にっ'), { t: 'きをかく' }] })
    expect(rules(run(ex).errors, 'reading-not-in-kanji').map((x) => x.id)).toEqual(['1-日-3'])
    ex[ex.length - 1].allowSoundChange = true
    expect(rules(run(ex).errors, 'reading-not-in-kanji')).toEqual([])
  })

  it('kanji segment without r', () => {
    const ex = baseExamples()
    ex[0].segments = [T('一', 'いち'), { t: '番' }]
    const { errors } = run(ex, [k('番', 1, ['ばん'])])
    expect(rules(errors, 'missing-ruby').map((x) => x.id)).toEqual(['1-一-1'])
  })

  it('same kanji outside the target', () => {
    const ex = baseExamples()
    ex[0].segments = [T('一', 'いち'), { t: 'と' }, { t: '一', r: 'ひと' }]
    expect(rules(run(ex).errors, 'same-char-elsewhere').map((x) => x.id)).toEqual(['1-一-1'])
  })

  it('kanji not in the master', () => {
    const ex = baseExamples()
    ex[0].segments = [T('一', 'いち'), { t: '猫', r: 'ねこ' }]
    expect(rules(run(ex).errors, 'unknown-kanji').map((x) => x.id)).toEqual(['1-一-1'])
  })

  it('jukujikun containing the target', () => {
    const ex = baseExamples()
    ex[1].segments = [T('一', 'ひと'), { t: '人', r: 'り' }, { t: 'でいく' }]
    const { errors } = run(ex)
    const hit = rules(errors, 'jukujikun')
    expect(hit.map((x) => x.id)).toEqual(['1-一-2'])
    expect(hit[0].detail).toContain('一人')
  })

  const extra = [k('中', 1, ['ちゅう']), k('二', 1, ['に']), k('十', 1, ['じゅう']), k('大', 1, ['だい']), k('数', 2, ['すう']), k('今', 2, ['こん'])]
  const withSegs = (char: string, segments: Seg[], targetReading: string) => {
    const ex = baseExamples()
    ex.push({ id: 'x-1', char, targetReading, segments })
    return rules(run(ex, extra).errors, 'jukujikun').filter((e) => e.id === 'x-1')
  }

  it('jukujikun is judged by reading: ついたち is an error, いちにちじゅう / にじゅうにん / おおにんずう pass', () => {
    expect(withSegs('一', [T('一', 'ついたち'), { t: '日', r: '' }], 'ついたち')).toHaveLength(1)
    expect(withSegs('一', [{ t: '一', r: 'つい', target: true }, { t: '日', r: 'たち' }], 'つい')).toHaveLength(1)
    expect(withSegs('一', [T('一', 'いち'), { t: '日', r: 'にち' }, { t: '中', r: 'じゅう' }], 'いち')).toEqual([])
    expect(withSegs('十', [{ t: '二', r: 'に' }, T('十', 'じゅう'), { t: '人', r: 'にん' }], 'じゅう')).toEqual([])
    expect(withSegs('大', [{ t: '大', r: 'おお', target: true }, { t: '人', r: 'にん' }, { t: '数', r: 'ずう' }], 'おお')).toEqual([])
  })

  it('今日 read きょう is an error', () => {
    expect(withSegs('今', [{ t: '今', r: 'きょ', target: true }, { t: '日', r: 'う' }], 'きょ')).toHaveLength(1)
  })

  it('date words that are not 付表 pass (七日 なの+か, 十日 とお+か)', () => {
    const more = [...extra, k('七', 1, ['しち', 'なの'])]
    const ex = baseExamples()
    ex.push({ id: 'x-1', char: '七', targetReading: 'なの', segments: [T('七', 'なの'), { t: '日', r: 'か' }] })
    ex.push({ id: 'x-2', char: '十', targetReading: 'とお', segments: [T('十', 'とお'), { t: '日', r: 'か' }] })
    const { errors } = checkData({ master: [...master, ...more], grade: 1, examples: ex })
    expect(errors.filter((e) => e.id === 'x-1')).toEqual([])
    expect(rules(errors, 'jukujikun')).toEqual([])
  })

  it('okurigana must match the text after the target', () => {
    const ok = baseExamples()
    expect(rules(run(ok).errors, 'okurigana-mismatch')).toEqual([])
    const bad = baseExamples()
    bad[5].segments = [T('上', 'あ'), { t: 'げた' }]
    expect(rules(run(bad).errors, 'okurigana-mismatch').map((x) => x.id)).toEqual(['1-上-2'])
  })

  it('malformed segments are an ERROR, not a crash', () => {
    const ex = baseExamples() as any[]
    ex.push({ id: 'bad-1', char: '一', targetReading: 'いち' })
    ex.push({ id: 'bad-2', char: '一', targetReading: 'いち', segments: 'x' })
    ex.push({ id: 'bad-3', char: '一', targetReading: 'いち', segments: [null] })
    ex.push(null)
    const { errors } = run(ex)
    expect(rules(errors, 'malformed').map((x) => x.id)).toEqual(['bad-1', 'bad-2', 'bad-3', '?'])
  })

  it('jukujikun elsewhere in the sentence (not containing target) is not flagged', () => {
    const ex = baseExamples()
    ex[7].segments = [T('日', 'ひ'), { t: 'に' }, { t: '一', r: 'ひと' }, { t: '人', r: 'り' }]
    expect(rules(run(ex).errors, 'jukujikun')).toEqual([])
  })

  it('a reading with 0 examples', () => {
    const ex = baseExamples().filter((e) => e.id !== '1-日-2')
    const cov = rules(run(ex).errors, 'reading-uncovered')
    expect(cov).toHaveLength(1)
    expect(cov[0].id).toBe('日')
    expect(cov[0].detail).toContain('ひ')
  })
})

describe('checkData: reviews', () => {
  it('3+ above-grade kanji', () => {
    const ex = baseExamples()
    ex[0].segments = [
      T('一', 'いち'),
      { t: '校', r: 'こう' },
      { t: '学', r: 'がく' },
      { t: '先', r: 'せん' },
    ]
    const { errors, reviews } = run(ex)
    expect(errors).toEqual([])
    expect(rules(reviews, 'upper-grade-kanji').map((x) => x.id)).toEqual(['1-一-1'])
  })

  it('2 above-grade kanji is fine', () => {
    const ex = baseExamples()
    ex[0].segments = [T('一', 'いち'), { t: '校', r: 'こう' }, { t: '学', r: 'がく' }]
    expect(rules(run(ex).reviews, 'upper-grade-kanji')).toEqual([])
  })

  it('longer than 20 characters', () => {
    const ex = baseExamples()
    ex[0].segments = [T('一', 'いち'), { t: 'あ'.repeat(20) }]
    expect(rules(run(ex).reviews, 'too-long').map((x) => x.id)).toEqual(['1-一-1'])
    ex[0].segments = [T('一', 'いち'), { t: 'あ'.repeat(19) }]
    expect(rules(run(ex).reviews, 'too-long')).toEqual([])
  })
})

describe('canFormReading', () => {
  it('plain readings must match exactly', () => {
    expect(canFormReading('ひと', 'ひと')).toBe(true)
    expect(canFormReading('ひと', 'ひ')).toBe(false)
    expect(canFormReading('ひと', 'ひと', 'り')).toBe(false)
  })
  it('okurigana readings compare the stem and require okurigana', () => {
    expect(canFormReading('あ.がる', 'あ', 'がる')).toBe(true)
    expect(canFormReading('あ.がる', 'あ', 'がった')).toBe(true)
    expect(canFormReading('あ.がる', 'あ')).toBe(false)
    expect(canFormReading('あ.がる', 'あ', 'げる')).toBe(false)
    expect(canFormReading('あ.がる', 'う', 'がる')).toBe(false)
  })
  it('single-kana okurigana may conjugate freely', () => {
    expect(canFormReading('か.く', 'か', 'いた')).toBe(true)
    expect(canFormReading('み.る', 'み', 'た')).toBe(true)
  })
  it('sound change: dakuten/handakuten on the first kana, final つち く き to っ, nothing else', () => {
    expect(canFormReading('かみ', 'がみ', undefined, true)).toBe(true)
    expect(canFormReading('かみ', 'がみ')).toBe(false)
    expect(canFormReading('はつ', 'ばつ', undefined, true)).toBe(true)
    expect(canFormReading('はつ', 'ぱつ', undefined, true)).toBe(true)
    expect(canFormReading('はつ', 'ぱっ', undefined, true)).toBe(true)
    expect(canFormReading('にち', 'にっ', undefined, true)).toBe(true)
    expect(canFormReading('がく', 'がっ', undefined, true)).toBe(true)
    expect(canFormReading('いき', 'いっ', undefined, true)).toBe(true)
    expect(canFormReading('こう', 'ごう', undefined, true)).toBe(true)
    expect(canFormReading('かみ', 'かび', undefined, true)).toBe(false)
    expect(canFormReading('かみ', 'ほみ', undefined, true)).toBe(false)
    expect(canFormReading('しん', 'しっ', undefined, true)).toBe(false)
  })
})

describe('JUKUJIKUN list', () => {
  it('contains the common 付表 words and no duplicates', () => {
    for (const w of ['今日', '明日', '昨日', '上手', '下手', '大人', '一人', '二人', '七夕', '時計', '眼鏡', '友達', '部屋', '真っ赤', '真っ青', '八百屋', '迷子', '博士']) {
      expect(JUKUJIKUN.map((e) => e.word), w).toContain(w)
    }
    expect(new Set(JUKUJIKUN.map((e) => `${e.word}/${e.reading}`)).size).toBe(JUKUJIKUN.length)
  })
})

describe('quiz-exclude', () => {
  const runEx = (examples: Ex[], exclude: Record<string, string[]>) =>
    checkData({ master, grade: 1, examples, exclude })

  it('does not require coverage of an excluded reading', () => {
    const ex = baseExamples().filter((e) => e.id !== '1-日-2')
    expect(rules(runEx(ex, {}).errors, 'reading-uncovered')).toHaveLength(1)
    expect(rules(runEx(ex, { 日: ['ひ'] }).errors, 'reading-uncovered')).toEqual([])
  })

  it('errors when an example targets an excluded reading', () => {
    const { errors } = runEx(baseExamples(), { 日: ['ひ'] })
    expect(rules(errors, 'excluded-reading').map((x) => x.id)).toEqual(['1-日-2'])
  })

  it('errors when an excluded reading is not in the master', () => {
    const { errors } = runEx(baseExamples(), { 日: ['ぬ'], 猫: ['ねこ'] })
    expect(rules(errors, 'exclude-unknown-reading').map((x) => x.id).sort()).toEqual(['日', '猫'])
  })

  it('build-grades moves excluded readings to extraReadings', () => {
    const data = buildGradeData(master, 1, [], { 一: ['いち'], 上: ['あ.がる'] })
    const one = data.kanji.find((x) => x.char === '一')!
    expect(one.readings).toEqual(['ひと'])
    expect(one.extraReadings).toEqual(['いち'])
    expect(data.kanji.find((x) => x.char === '上')?.extraReadings).toEqual(['あ.がる'])
    expect(data.kanji.find((x) => x.char === '日')).not.toHaveProperty('extraReadings')
  })

  it('the shipped quiz-exclude.json only names readings that exist in the master', () => {
    const real = JSON.parse(readFileSync('data/source/kanji-master.json', 'utf8'))
    const exclude = JSON.parse(readFileSync('data/source/quiz-exclude.json', 'utf8'))
    for (const [c, rs] of Object.entries(exclude as Record<string, string[]>)) {
      const m = real.find((x: { char: string }) => x.char === c)
      for (const r of rs) expect(m?.readings, `${c} ${r}`).toContain(r)
    }
  })

  it('malformed: non-string r or targetReading', () => {
    const ex = baseExamples() as any[]
    ex.push({ id: 'bad-r', char: '一', targetReading: 'いち', segments: [{ t: '一', r: 5, target: true }] })
    ex.push({ id: 'bad-tr', char: '一', targetReading: 7, segments: [{ t: '一', r: 'いち', target: true }] })
    expect(rules(run(ex).errors, 'malformed').map((x) => x.id)).toEqual(['bad-r', 'bad-tr'])
  })
})

describe('grades.json available', () => {
  it('drops grades whose grade{n}.json no longer exists', () => {
    expect(mergeAvailable([1, 2], [3], (g) => g !== 2)).toEqual([1, 3])
  })

  it('keeps earlier builds and adds the grade just built, sorted and unique', () => {
    expect(mergeAvailable([], [])).toEqual([])
    expect(mergeAvailable([2], [1])).toEqual([1, 2])
    expect(mergeAvailable([1, 2], [2])).toEqual([1, 2])
    expect(mergeAvailable([9, 'x'] as any, [3])).toEqual([3])
  })
})
