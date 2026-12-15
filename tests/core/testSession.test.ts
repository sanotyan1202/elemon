import { describe, it, expect } from 'vitest'
import { grade1Fixture, tinyFixture } from '../fixtures'
import { questionId } from '../../src/core/types'
import {
  startSession,
  sessionReducer,
  scoreOf,
  percentScoreOf,
  type SessionQuestion,
} from '../../src/core/testSession'

const toQuestions = (examples: typeof grade1Fixture.examples): SessionQuestion[] =>
  examples.map((example) => ({
    questionId: questionId(example.id, 'read'),
    example,
    choices: [example.targetReading],
  }))

describe('testSession', () => {
  it('10問すべて正解 → finished、100/100', () => {
    let s = startSession(toQuestions(grade1Fixture.examples))
    expect(s.phase).toBe('asking')
    for (let i = 0; i < 10; i++) {
      s = sessionReducer(s, { type: 'answer', given: 'x', correct: true })
      expect(s.phase).toBe('feedback')
      s = sessionReducer(s, { type: 'next' })
    }
    expect(s.phase).toBe('finished')
    expect(s.answers).toHaveLength(10)
    expect(s.answers[0].char).toBe(grade1Fixture.examples[0].char)
    expect(scoreOf(s)).toEqual({ score: 100, max: 100 })
  })

  it('feedback 中の2回目の answer は無視される', () => {
    let s = startSession(toQuestions(tinyFixture.examples))
    s = sessionReducer(s, { type: 'answer', given: 'a', correct: false })
    const again = sessionReducer(s, { type: 'answer', given: 'b', correct: true })
    expect(again).toBe(s)
    expect(again.answers).toHaveLength(1)
    expect(again.answers[0].correct).toBe(false)
  })

  it('asking 中の next は無視される', () => {
    const s = startSession(toQuestions(tinyFixture.examples))
    expect(sessionReducer(s, { type: 'next' })).toBe(s)
  })

  it('next with an index only moves on from that question (the auto-advance never skips two)', () => {
    let s = startSession(toQuestions(tinyFixture.examples.slice(0, 3)))
    s = sessionReducer(s, { type: 'answer', given: 'x', correct: true })
    s = sessionReducer(s, { type: 'next', index: 0 })
    expect(s.index).toBe(1)
    s = sessionReducer(s, { type: 'answer', given: 'x', correct: true })
    // 前の問題の つぎへ がおくれて来ても、すすまない
    expect(sessionReducer(s, { type: 'next', index: 0 })).toBe(s)
    expect(sessionReducer(s, { type: 'next', index: 1 }).index).toBe(2)
  })

  it('3問中2問正解 → 20/30', () => {
    let s = startSession(toQuestions(tinyFixture.examples.slice(0, 3)))
    for (const correct of [true, false, true]) {
      s = sessionReducer(s, { type: 'answer', given: 'x', correct })
      s = sessionReducer(s, { type: 'next' })
    }
    expect(s.phase).toBe('finished')
    expect(scoreOf(s)).toEqual({ score: 20, max: 30 })
  })

  it('finished では何も変わらない', () => {
    let s = startSession(toQuestions(tinyFixture.examples.slice(0, 1)))
    s = sessionReducer(s, { type: 'answer', given: 'x', correct: true })
    s = sessionReducer(s, { type: 'next' })
    expect(sessionReducer(s, { type: 'next' })).toBe(s)
    expect(sessionReducer(s, { type: 'answer', given: 'x', correct: true })).toBe(s)
  })

  it('without a limit, wrong answers never end the session early', () => {
    let s = startSession(toQuestions(tinyFixture.examples.slice(0, 3)))
    for (let i = 0; i < 3; i++) {
      s = sessionReducer(s, { type: 'answer', given: 'x', correct: false })
      s = sessionReducer(s, { type: 'next' })
    }
    expect(s.phase).toBe('finished')
    expect(s.answers).toHaveLength(3)
    expect(s.knockedOut).toBe(false)
  })

  it('the wrong answer that empties the player HP finishes the session at once (KO)', () => {
    let s = startSession(toQuestions(grade1Fixture.examples), 2)
    s = sessionReducer(s, { type: 'answer', given: 'x', correct: false })
    expect(s.phase).toBe('feedback')
    s = sessionReducer(s, { type: 'next' })
    s = sessionReducer(s, { type: 'answer', given: 'x', correct: true })
    s = sessionReducer(s, { type: 'next' })
    expect(s.knockedOut).toBe(false)
    s = sessionReducer(s, { type: 'answer', given: 'x', correct: false })
    expect(s.phase).toBe('finished')
    expect(s.knockedOut).toBe(true)
    expect(s.answers).toHaveLength(3)
    expect(s.index).toBe(2)
    // そのあとは なにも かわらない
    expect(sessionReducer(s, { type: 'next' })).toBe(s)
    expect(sessionReducer(s, { type: 'answer', given: 'x', correct: true })).toBe(s)
    // 点数は 全問のうちの 正解の数で（のこりは 0てん）
    expect(scoreOf(s)).toEqual({ score: 10, max: 100 })
    expect(percentScoreOf(s)).toEqual({ score: 10, max: 100 })
  })

  it('one hit is enough when the player can take only one', () => {
    let s = startSession(toQuestions(tinyFixture.examples.slice(0, 3)), 1)
    s = sessionReducer(s, { type: 'answer', given: 'x', correct: false })
    expect(s).toMatchObject({ phase: 'finished', knockedOut: true })
    expect(s.answers).toHaveLength(1)
  })

  it('the last question answered wrong at 0 HP is still a KO', () => {
    let s = startSession(toQuestions(tinyFixture.examples.slice(0, 2)), 1)
    s = sessionReducer(s, { type: 'answer', given: 'x', correct: true })
    s = sessionReducer(s, { type: 'next' })
    s = sessionReducer(s, { type: 'answer', given: 'x', correct: false })
    expect(s).toMatchObject({ phase: 'finished', knockedOut: true })
  })

  it('percentScoreOf is out of 100 and gives 100 only when all are correct', () => {
    const run = (results: boolean[]) => {
      const examples = Array.from({ length: results.length }, (_, i) => grade1Fixture.examples[i % 10])
      let s = startSession(toQuestions(examples))
      for (const correct of results) {
        s = sessionReducer(s, { type: 'answer', given: 'x', correct })
        s = sessionReducer(s, { type: 'next' })
      }
      return percentScoreOf(s)
    }
    expect(run([true, true, true])).toEqual({ score: 100, max: 100 })
    expect(run([true, false, true])).toEqual({ score: 67, max: 100 })
    expect(run([...Array(12).fill(true), false])).toEqual({ score: 92, max: 100 })
    expect(run([...Array(199).fill(true), false]).score).toBe(99)
  })
})
