import { describe, it, expect } from 'vitest'
import { grade1Fixture, tinyFixture } from '../fixtures'
import { questionId } from '../../src/core/types'
import {
  startSession,
  sessionReducer,
  scoreOf,
  percentScoreOf,
  correctCountOf,
  MAX_BATTLE_QUESTIONS,
  type SessionQuestion,
  type SessionState,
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

  it('correctCountOf counts the correct answers out of the answered ones', () => {
    let s = startSession(toQuestions(tinyFixture.examples.slice(0, 3)))
    s = sessionReducer(s, { type: 'answer', given: 'x', correct: true })
    s = sessionReducer(s, { type: 'next' })
    s = sessionReducer(s, { type: 'answer', given: 'x', correct: false })
    expect(correctCountOf(s)).toEqual({ correct: 1, answered: 2 })
  })

  it('a session started with practiceOnMiss but no hits works like the fixed list', () => {
    let s = startSession(toQuestions(tinyFixture.examples.slice(0, 2)), null)
    s = sessionReducer(s, { type: 'answer', given: 'x', correct: false })
    s = sessionReducer(s, { type: 'next' })
    expect(s.phase).toBe('asking')
    expect(s.index).toBe(1)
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

describe('stage battle (until the enemy is defeated)', () => {
  const ten = () => toQuestions(grade1Fixture.examples)
  /** 答えを じゅんに 入れる（feedback のあと next、練習なら practiced） */
  const play = (s: SessionState, results: boolean[], cleanPractice = true): SessionState => {
    for (const correct of results) {
      if (s.phase === 'finished') break
      s = sessionReducer(s, { type: 'answer', given: 'x', correct })
      if (s.phase === 'finished') break
      s = sessionReducer(s, { type: 'next' })
      if (s.phase === 'practice') s = sessionReducer(s, { type: 'practiced', clean: cleanPractice })
    }
    return s
  }
  const chars = (s: SessionState) => s.questions.map((q) => q.example.char)

  it('ends as soon as the needed correct answers are reached (after the feedback)', () => {
    let s = startSession(ten(), 5, { hitsToWin: 8 })
    expect(s.questions).toHaveLength(1)
    s = play(s, Array(7).fill(true))
    expect(s.phase).toBe('asking')
    s = sessionReducer(s, { type: 'answer', given: 'x', correct: true })
    expect(s.phase).toBe('feedback')
    s = sessionReducer(s, { type: 'next' })
    expect(s.phase).toBe('finished')
    expect(s.knockedOut).toBe(false)
    expect(s.answers).toHaveLength(8)
    expect(correctCountOf(s)).toEqual({ correct: 8, answered: 8 })
  })

  it('asks every char once, then the missed chars again, until the enemy is defeated', () => {
    let s = startSession(ten(), 8, { hitsToWin: 8 })
    // 1巡目: 一・二・三 を まちがえ、のこり 7 字は せいかい
    s = play(s, [false, false, false, true, true, true, true, true, true, true])
    expect(chars(s)).toEqual(['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '一'])
    expect(s.phase).toBe('asking')
    s = play(s, [true])
    expect(s.phase).toBe('finished')
    expect(correctCountOf(s)).toEqual({ correct: 8, answered: 11 })
  })

  it('repeats the missed chars round after round', () => {
    let s = startSession(toQuestions(grade1Fixture.examples.slice(0, 4)), 8, { hitsToWin: 8 })
    s = play(s, [false, true, false, true]) // 1巡目: 一・三 まちがい
    expect(chars(s).slice(4)).toEqual(['一'])
    s = play(s, [false, true]) // 2巡目: 一 まちがい、三 せいかい
    expect(chars(s).slice(4)).toEqual(['一', '三', '一'])
  })

  it('never asks the same char twice in a row (rotates the round)', () => {
    let s = startSession(ten(), 8, { hitsToWin: 8 })
    // 1巡目: 九・十 を まちがえる → 2巡目は 十 から ではなく 九 から（十 は さいごに 出たので）
    s = play(s, [true, true, true, true, true, true, true, true, false, false].slice(0, 7))
    s = play(s, [false, false, false]) // 八・九・十 まちがい（7 せいかい）
    expect(chars(s)[10]).not.toBe('十')
    expect(chars(s).slice(10)).toEqual(['八'])
  })

  it('puts another char in between when the only missed char was the last one asked', () => {
    let s = startSession(toQuestions(grade1Fixture.examples.slice(0, 3)), 8, { hitsToWin: 8 })
    s = play(s, [true, true, false]) // 三 だけ まちがい（さいごに 出た）
    const c = chars(s)
    expect(c[3]).not.toBe('三')
    s = play(s, [true])
    expect(chars(s)[4]).toBe('三')
  })

  it('starts a full round again when nothing was missed and the enemy is still standing', () => {
    let s = startSession(toQuestions(grade1Fixture.examples.slice(0, 3)), 8, { hitsToWin: 8 })
    s = play(s, [true, true, true])
    expect(chars(s)).toEqual(['一', '二', '三', '一'])
    s = play(s, [true, true, true, true, true])
    expect(s.phase).toBe('finished')
    expect(correctCountOf(s).correct).toBe(8)
  })

  it('is knocked out by the hit that empties the HP', () => {
    let s = startSession(ten(), 2, { hitsToWin: 8 })
    s = play(s, [false, true, false])
    expect(s).toMatchObject({ phase: 'finished', knockedOut: true })
  })

  it('stops after maxQuestions as a loss', () => {
    let s = startSession(toQuestions(grade1Fixture.examples.slice(0, 2)), null, { hitsToWin: 8, maxQuestions: 5 })
    s = play(s, [false, false, false, false, false, false, false])
    expect(s.phase).toBe('finished')
    expect(s.knockedOut).toBe(false)
    expect(s.answers).toHaveLength(5)
  })

  it('the default cap is 15 correct + 7 misses, longer by the heals (at most 40)', () => {
    expect(MAX_BATTLE_QUESTIONS).toBe(22)
    // 回復なし: 3問で おわり
    let s = startSession(ten(), null, { hitsToWin: 15, maxQuestions: 3, practiceOnMiss: true })
    s = play(s, Array(10).fill(false), false)
    expect(s.phase).toBe('finished')
    expect(s.answers).toHaveLength(3)
    // 回復するたびに のびるが 40 まで
    s = startSession(ten(), null, { hitsToWin: 15, practiceOnMiss: true })
    s = play(s, Array(60).fill(false), true)
    expect(s.phase).toBe('finished')
    expect(s.answers).toHaveLength(40)
  })

  describe('heal practice after a wrong answer', () => {
    it('goes to practice after a wrong answer, and a clean practice heals one hit', () => {
      let s = startSession(ten(), 3, { hitsToWin: 8, practiceOnMiss: true })
      s = sessionReducer(s, { type: 'answer', given: 'x', correct: false })
      expect(s.damage).toBe(1)
      s = sessionReducer(s, { type: 'next' })
      expect(s.phase).toBe('practice')
      expect(s.index).toBe(0)
      // 練習中の answer / next は むし
      expect(sessionReducer(s, { type: 'answer', given: 'x', correct: true })).toBe(s)
      expect(sessionReducer(s, { type: 'next' })).toBe(s)
      s = sessionReducer(s, { type: 'practiced', clean: true })
      expect(s).toMatchObject({ phase: 'asking', index: 1, damage: 0, heals: 1 })
      // 練習は 答えに 数えない
      expect(s.answers).toHaveLength(1)
    })

    it('no heal when the practice had a mistake', () => {
      let s = startSession(ten(), 3, { hitsToWin: 8, practiceOnMiss: true })
      s = play(s, [false], false)
      expect(s).toMatchObject({ phase: 'asking', damage: 1, heals: 0 })
    })

    it('healing lets the player take more hits than toFaint wrong answers', () => {
      let s = startSession(ten(), 2, { hitsToWin: 8, practiceOnMiss: true })
      s = play(s, [false, false, false])
      expect(s.knockedOut).toBe(false)
      expect(s.damage).toBe(0)
      expect(s.heals).toBe(3)
      // 練習を まちがえると へったまま
      s = play(s, [false], false)
      s = sessionReducer(s, { type: 'answer', given: 'x', correct: false })
      expect(s.knockedOut).toBe(true)
    })

    it('HP never goes over the max (heal at full HP does nothing)', () => {
      let s = startSession(ten(), 3, { hitsToWin: 8, practiceOnMiss: true })
      s = sessionReducer(s, { type: 'answer', given: 'x', correct: false })
      s = sessionReducer(s, { type: 'next' })
      s = sessionReducer(s, { type: 'practiced', clean: true })
      expect(s.damage).toBe(0)
      expect(s.damage).toBeGreaterThanOrEqual(0)
    })

    it('a KO skips the practice', () => {
      let s = startSession(ten(), 1, { hitsToWin: 8, practiceOnMiss: true })
      s = sessionReducer(s, { type: 'answer', given: 'x', correct: false })
      expect(s).toMatchObject({ phase: 'finished', knockedOut: true })
    })

    it('no practice after a correct answer', () => {
      let s = startSession(ten(), 3, { hitsToWin: 8, practiceOnMiss: true })
      s = sessionReducer(s, { type: 'answer', given: 'x', correct: true })
      s = sessionReducer(s, { type: 'next' })
      expect(s.phase).toBe('asking')
    })

    it('practice index guard: practiced is ignored outside practice', () => {
      const s = startSession(ten(), 3, { hitsToWin: 8, practiceOnMiss: true })
      expect(sessionReducer(s, { type: 'practiced', clean: true })).toBe(s)
    })
  })
})
