import { describe, expect, it } from 'vitest'
import { checkData } from '../../scripts/lib/check.mjs'

type Seg = { t: string; r?: string; target?: true }
type Ex = { id: string; char: string; targetReading: string; segments: Seg[] }

const k = (char: string, grade: number, readings: string[]) => ({ char, grade, strokeCount: 1, readings })
const master = [k('公', 2, ['こう']), k('園', 2, ['えん']), k('電', 2, ['でん']), k('車', 1, ['しゃ'])]

const ex = (id: string, char: string, reading: string, segments: Seg[]): Ex => ({ id, char, targetReading: reading, segments })
const T = (t: string, r: string): Seg => ({ t, r, target: true })

const koen = (id: string): Ex => ex(id, '公', 'こう', [T('公', 'こう'), { t: '園', r: 'えん' }, { t: 'で あそぶ' }])
const koen2 = (id: string): Ex => ex(id, '園', 'えん', [{ t: '公', r: 'こう' }, T('園', 'えん'), { t: 'で あそぶ' }])

const run = (examples: Ex[], otherExamples: Ex[] = []) =>
  checkData({ master, grade: 2, examples, otherExamples })

describe('duplicate-sentence', () => {
  it('is an ERROR when two sentences of the grade have the same text (spaces ignored)', () => {
    const { errors } = run([koen('2-公-1'), koen2('2-園-1')])
    expect(errors.filter((e) => e.rule === 'duplicate-sentence').map((e) => e.id)).toEqual(['2-園-1'])
  })
  it('is an ERROR against a sentence of another grade', () => {
    const other = ex('1-公-1', '公', 'こう', [T('公', 'こう'), { t: '園', r: 'えん' }, { t: 'であそぶ' }])
    const { errors } = run([koen('2-公-1')], [other])
    expect(errors.some((e) => e.rule === 'duplicate-sentence' && e.id === '2-公-1' && e.detail.includes('1-公-1'))).toBe(true)
  })
  it('does not fire for different sentences', () => {
    const { errors } = run([koen('2-公-1'), ex('2-電-1', '電', 'でん', [T('電', 'でん'), { t: '車', r: 'しゃ' }, { t: 'に のる' }])])
    expect(errors.filter((e) => e.rule === 'duplicate-sentence')).toEqual([])
  })
})

describe('near-duplicate', () => {
  it('is a REVIEW when one compound is used for two different target kanji', () => {
    const other = ex('2-園-1', '園', 'えん', [{ t: '公', r: 'こう' }, T('園', 'えん'), { t: 'に いく' }])
    const { reviews, errors } = run([koen('2-公-1')], [other])
    expect(errors.filter((e) => e.rule === 'duplicate-sentence')).toEqual([])
    expect(reviews.filter((r) => r.rule === 'near-duplicate').map((r) => r.id)).toEqual(['2-公-1'])
  })
  it('is silent for the same kanji twice or a single-kanji word', () => {
    const a = koen('2-公-1')
    const b = ex('2-公-2', '公', 'こう', [T('公', 'こう'), { t: '園', r: 'えん' }, { t: 'へ いく' }])
    const { reviews } = run([a, b])
    expect(reviews.filter((r) => r.rule === 'near-duplicate')).toEqual([])
  })
})
