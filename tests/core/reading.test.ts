import { describe, expect, it } from 'vitest'
import { answerReading, displayReading, plainReading, stemReading } from '../../src/core/reading'
import type { Example } from '../../src/core/types'

const base: Example = {
  id: 'a1',
  char: '上',
  segments: [{ t: '上', r: 'あ', target: true }, { t: 'がる' }],
  targetReading: 'あ',
}

describe('reading helpers', () => {
  it('answerReading is the kanji part only (no okurigana)', () => {
    expect(answerReading({ ...base, okurigana: 'がる' })).toBe('あ')
    expect(answerReading(base)).toBe('あ')
  })
  it('stemReading drops everything from the dot', () => {
    expect(stemReading('やす.める')).toBe('やす')
    expect(stemReading('ジョウ')).toBe('ジョウ')
    expect(stemReading('やま')).toBe('やま')
  })
  it('plainReading removes the dot', () => {
    expect(plainReading('あ.がる')).toBe('あがる')
    expect(plainReading('やま')).toBe('やま')
  })
  it('displayReading shows okurigana in parentheses', () => {
    expect(displayReading('あ.がる')).toBe('あ（がる）')
    expect(displayReading('やま')).toBe('やま')
  })
})
