import { describe, expect, it } from 'vitest'
import { answerReading, displayReading, plainReading } from '../../src/core/reading'
import type { Example } from '../../src/core/types'

const base: Example = {
  id: 'a1',
  char: '上',
  segments: [{ t: '上', r: 'あ', target: true }, { t: 'がる' }],
  targetReading: 'あ',
}

describe('reading helpers', () => {
  it('answerReading appends okurigana', () => {
    expect(answerReading({ ...base, okurigana: 'がる' })).toBe('あがる')
    expect(answerReading(base)).toBe('あ')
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
