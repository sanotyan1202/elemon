import { describe, it, expect } from 'vitest'
import { grade1Fixture, tinyFixture } from '../fixtures'
import { questionId } from '../../src/core/types'
import {
  startSession,
  sessionReducer,
  MAX_BATTLE_QUESTIONS,
  mixReadWrite,
  type SessionQuestion,
  type SessionState,
} from '../../src/core/testSession'
import { FAINT_MAX, HITS_MAX } from '../../src/core/monster'

/** 正解の数 / 答えた数 */
const correctCountOf = (s: SessionState) => ({
  correct: s.answers.filter((a) => a.correct).length,
  answered: s.answers.length,
})

const toQuestions = (examples: typeof grade1Fixture.examples): SessionQuestion[] =>
  examples.map((example) => ({
    questionId: questionId(example.id, 'read'),
    example,
    choices: [example.targetReading],
  }))

describe('testSession', () => {
  it('10問すべて正解 → finished', () => {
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
    expect(correctCountOf(s)).toEqual({ correct: 10, answered: 10 })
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

  it('3問中2問正解', () => {
    let s = startSession(toQuestions(tinyFixture.examples.slice(0, 3)))
    for (const correct of [true, false, true]) {
      s = sessionReducer(s, { type: 'answer', given: 'x', correct })
      s = sessionReducer(s, { type: 'next' })
    }
    expect(s.phase).toBe('finished')
    expect(correctCountOf(s)).toEqual({ correct: 2, answered: 3 })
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
    expect(correctCountOf(s)).toEqual({ correct: 1, answered: 3 })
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

  it('a session started with practiceOnMiss but no hits works like the fixed list', () => {
    let s = startSession(toQuestions(tinyFixture.examples.slice(0, 2)), null)
    s = sessionReducer(s, { type: 'answer', given: 'x', correct: false })
    s = sessionReducer(s, { type: 'next' })
    expect(s.phase).toBe('asking')
    expect(s.index).toBe(1)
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

  it('the boss queue tracks questions, not chars: the read and write of one char are separate', () => {
    const ex = grade1Fixture.examples
    const q = (i: number, type: 'read' | 'write'): SessionQuestion => ({
      questionId: questionId(ex[i].id, type),
      example: ex[i],
      choices: [],
      type,
    })
    // 一(よみ)・一(かき)・二(よみ)
    let s = startSession([q(0, 'read'), q(0, 'write'), q(1, 'read')], 8, { hitsToWin: 8 })
    s = play(s, [false, false, true]) // 一 の よみ・かき 両方 まちがい
    const ids = s.questions.map((x) => x.questionId)
    expect(ids.slice(3)).toEqual([q(0, 'read').questionId])
    s = play(s, [true])
    expect(s.questions.map((x) => x.questionId).slice(3)).toEqual([q(0, 'read').questionId, q(0, 'write').questionId])
  })

  it('the same question never comes twice in a row (by questionId)', () => {
    const ex = grade1Fixture.examples
    const q = (i: number, type: 'read' | 'write'): SessionQuestion => ({
      questionId: questionId(ex[i].id, type),
      example: ex[i],
      choices: [],
      type,
    })
    let s = startSession([q(0, 'read'), q(0, 'write')], 8, { hitsToWin: 8 })
    s = play(s, [true, false]) // 一(かき) だけ まちがい（さいごに 出た）
    const ids = s.questions.map((x) => x.questionId)
    expect(ids[2]).not.toBe(ids[1])
    // 同じ字の よみは べつの問題なので はさんでよい
    expect(ids[2]).toBe(q(0, 'read').questionId)
  })

  it('the default cap is the most correct answers + the most misses, longer by the heals (at most 40)', () => {
    expect(MAX_BATTLE_QUESTIONS).toBe(HITS_MAX + FAINT_MAX)
    expect(MAX_BATTLE_QUESTIONS).toBe(20)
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
    it('goes to practice after a wrong answer, and a clean practice heals half a hit', () => {
      let s = startSession(ten(), 3, { hitsToWin: 8, practiceOnMiss: true })
      s = sessionReducer(s, { type: 'answer', given: 'x', correct: false })
      // ダメージは 半分の こうげきの 単位（ミス 1回 = 2）
      expect(s.damage).toBe(2)
      s = sessionReducer(s, { type: 'next' })
      expect(s.phase).toBe('practice')
      expect(s.index).toBe(0)
      // 練習中の answer / next は むし
      expect(sessionReducer(s, { type: 'answer', given: 'x', correct: true })).toBe(s)
      expect(sessionReducer(s, { type: 'next' })).toBe(s)
      s = sessionReducer(s, { type: 'practiced', clean: true })
      expect(s).toMatchObject({ phase: 'asking', index: 1, damage: 1, heals: 1 })
      // 練習は 答えに 数えない
      expect(s.answers).toHaveLength(1)
    })

    it('no heal when the practice had a mistake', () => {
      let s = startSession(ten(), 3, { hitsToWin: 8, practiceOnMiss: true })
      s = play(s, [false], false)
      expect(s).toMatchObject({ phase: 'asking', damage: 2, heals: 0 })
    })

    it('two heals undo one miss; without heals the second miss of toFaint 2 is a KO', () => {
      let s = startSession(ten(), 2, { hitsToWin: 8, practiceOnMiss: true })
      s = play(s, [false], false)
      s = sessionReducer(s, { type: 'answer', given: 'x', correct: false })
      expect(s.knockedOut).toBe(true)

      s = startSession(ten(), 2, { hitsToWin: 8, practiceOnMiss: true })
      s = play(s, [false, false]) // 2 → 1 → 3 → 2
      expect(s.knockedOut).toBe(false)
      expect(s).toMatchObject({ damage: 2, heals: 2 })
      s = sessionReducer(s, { type: 'answer', given: 'x', correct: false }) // 4 → やられる
      expect(s.knockedOut).toBe(true)
    })

    it('HP never goes over the max (heal at full HP does nothing)', () => {
      let s = startSession(ten(), 3, { hitsToWin: 8, practiceOnMiss: true })
      s = sessionReducer(s, { type: 'answer', given: 'x', correct: false })
      s = sessionReducer(s, { type: 'next' })
      expect(s.phase).toBe('practice')
      // 練習の 前に HP が まんタン（damage 0）に なっていても、回復で こえない
      s = sessionReducer({ ...s, damage: 0 }, { type: 'practiced', clean: true })
      expect(s.damage).toBe(0)
      expect(s.phase).toBe('asking')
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
    it('in a mixed battle only a wrong writing question brings the practice (a wrong reading question does not)', () => {
      const ex = grade1Fixture.examples
      const q = (i: number, type: 'read' | 'write'): SessionQuestion => ({
        questionId: questionId(ex[i].id, type),
        example: ex[i],
        choices: [],
        type,
      })
      let s = startSession(mixReadWrite([q(0, 'read'), q(1, 'read')], [q(0, 'write'), q(1, 'write')], true), 4, {
        hitsToWin: 8,
        practiceOnMiss: true,
      })
      expect(s.questions[0].type).toBe('read')
      s = sessionReducer(s, { type: 'answer', given: 'x', correct: false })
      s = sessionReducer(s, { type: 'next' })
      expect(s).toMatchObject({ phase: 'asking', index: 1 })
      expect(s.questions[1].type).toBe('write')
      s = sessionReducer(s, { type: 'answer', given: '', correct: false })
      s = sessionReducer(s, { type: 'next' })
      expect(s).toMatchObject({ phase: 'practice', index: 1, damage: 4 })
      s = sessionReducer(s, { type: 'practiced', clean: true })
      expect(s).toMatchObject({ phase: 'asking', index: 2, damage: 3, heals: 1 })
    })
  })

  describe('mixReadWrite (the order of a mixed stage battle)', () => {
    const ex = grade1Fixture.examples.slice(0, 10)
    const q = (i: number, type: 'read' | 'write'): SessionQuestion => ({
      questionId: questionId(ex[i].id, type),
      example: ex[i],
      choices: [],
      type,
    })
    const reads = ex.map((_, i) => q(i, 'read'))
    const writes = ex.map((_, i) => q(i, 'write'))

    it('has every question once, half reading and half writing, alternating', () => {
      for (const readFirst of [true, false]) {
        const mixed = mixReadWrite(reads, writes, readFirst)
        expect(mixed).toHaveLength(20)
        expect(new Set(mixed.map((x) => x.questionId)).size).toBe(20)
        expect(mixed[0].type).toBe(readFirst ? 'read' : 'write')
        mixed.forEach((x, i) => i > 0 && expect(x.type).not.toBe(mixed[i - 1].type))
      }
    })

    it('keeps the reading and writing of one kanji far apart', () => {
      const mixed = mixReadWrite(reads, writes, true)
      const pos = (id: string) => mixed.findIndex((x) => x.questionId === id)
      ex.forEach((_, i) => {
        expect(Math.abs(pos(q(i, 'read').questionId) - pos(q(i, 'write').questionId))).toBeGreaterThanOrEqual(9)
      })
      // 字も つづかない
      mixed.forEach((x, i) => i > 0 && expect(x.example.char).not.toBe(mixed[i - 1].example.char))
    })

    it('puts the rest at the end when one side is shorter (kanji without stroke data)', () => {
      const mixed = mixReadWrite(reads.slice(0, 3), writes.slice(0, 1), true)
      expect(mixed.map((x) => x.type)).toEqual(['read', 'write', 'read', 'read'])
      expect(mixReadWrite([], [], true)).toEqual([])
    })

    it('a mixed battle runs until the enemy is defeated, with the first round in the mixed order', () => {
      const mixed = mixReadWrite(reads, writes, false)
      let s = startSession(mixed, 4, { hitsToWin: 10 })
      s = play(s, Array(10).fill(true))
      expect(s.phase).toBe('finished')
      expect(s.questions.map((x) => x.questionId)).toEqual(mixed.slice(0, 10).map((x) => x.questionId))
    })
  })
})
