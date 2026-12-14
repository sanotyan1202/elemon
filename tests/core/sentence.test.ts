import { describe, expect, it } from 'vitest'
import { toDisplayParts } from '../../src/core/sentence'
import type { Example, GradeMap } from '../../src/core/types'

const gradeOf: GradeMap = { 山: 1, 手: 1, 紙: 2, 書: 2 }

const yama: Example = {
  id: 'y1',
  char: '山',
  segments: [{ t: '山', r: 'やま', target: true }, { t: 'にのぼる' }],
  targetReading: 'やま',
}
const tegami: Example = {
  id: 't1',
  char: '紙',
  segments: [
    { t: '手', r: 'て' },
    { t: '紙', r: 'がみ', target: true },
    { t: 'を' },
    { t: '書', r: 'か' },
    { t: 'く' },
  ],
  targetReading: 'がみ',
}

describe('toDisplayParts', () => {
  it('read: target is shown as-is', () => {
    expect(toDisplayParts(yama, 'read', 1, gradeOf)).toEqual([
      { text: '山', kind: 'target' },
      { text: 'にのぼる', kind: 'plain' },
    ])
  })
  it('write: target becomes a blank with its reading', () => {
    expect(toDisplayParts(yama, 'write', 1, gradeOf)).toEqual([
      { text: '（やま）', kind: 'blank' },
      { text: 'にのぼる', kind: 'plain' },
    ])
  })
  it('read: target includes okurigana and the next segment is shortened', () => {
    const ex: Example = {
      id: 'a1',
      char: '上',
      segments: [{ t: '階段を' }, { t: '上', r: 'あ', target: true }, { t: 'がる' }],
      targetReading: 'あ',
      okurigana: 'がる',
    }
    expect(toDisplayParts(ex, 'read', 1, gradeOf)).toEqual([
      { text: '階段を', kind: 'plain' },
      { text: '上がる', kind: 'target' },
      { text: '', kind: 'plain' },
    ])
    const ex2: Example = { ...ex, segments: [{ t: '上', r: 'あ', target: true }, { t: 'がるよ' }] }
    expect(toDisplayParts(ex2, 'read', 1, gradeOf)).toEqual([
      { text: '上がる', kind: 'target' },
      { text: 'よ', kind: 'plain' },
    ])
  })
  it('write: okurigana example stays （あ）がる', () => {
    const ex: Example = {
      id: 'a1',
      char: '上',
      segments: [{ t: '上', r: 'あ', target: true }, { t: 'がる' }],
      targetReading: 'あ',
      okurigana: 'がる',
    }
    expect(toDisplayParts(ex, 'write', 1, gradeOf)).toEqual([
      { text: '（あ）', kind: 'blank' },
      { text: 'がる', kind: 'plain' },
    ])
  })
  it('keeps kanji at or below the grade', () => {
    const parts = toDisplayParts(tegami, 'read', 2, gradeOf)
    expect(parts.map((p) => p.text)).toEqual(['手', '紙', 'を', '書', 'く'])
  })
  it('uses the reading for kanji above the grade', () => {
    const parts = toDisplayParts(tegami, 'read', 1, gradeOf)
    expect(parts[0]).toEqual({ text: '手', kind: 'plain' })
    expect(parts[3]).toEqual({ text: 'か', kind: 'plain' })
  })
  it('treats kanji missing from gradeOf as above grade', () => {
    const ex: Example = { ...tegami, segments: [{ t: '谷', r: 'たに' }, { t: 'と' }] }
    expect(toDisplayParts(ex, 'read', 6, gradeOf)[0]).toEqual({ text: 'たに', kind: 'plain' })
  })
})
