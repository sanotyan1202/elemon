import type { Example, QuestionType } from './types'

/** 書きテストでは choices は空（計画2） */
export interface SessionQuestion {
  questionId: string
  example: Example
  choices: string[]
  /** 読み・書きのどちらか。なければテストの種類（読み/書きを混ぜるテスト用） */
  type?: QuestionType
}
/** practice: 書きバトルで まちがえた字の なぞり練習（つぎの 問題の前） */
export type Phase = 'asking' | 'feedback' | 'practice' | 'finished'
export interface SessionAnswer {
  questionId: string
  char: string
  given: string
  correct: boolean
}

/** ステージの バトル: 敵を たおすか やられるまで 問題が つづく */
export interface BattleQueue {
  /** そのステージの 字の問題（1字1問、出す順） */
  pool: SessionQuestion[]
  /** 敵を たおすのに 要る 正解の数 */
  hitsToWin: number
  /** 問題の数の 上限（ここまでで たおせなければ にげられた） */
  maxQuestions: number
  /** この巡の 出していない 問題 */
  rest: SessionQuestion[]
  /** この巡で まちがえた 問題（まちがえた順、字の重なりなし） */
  missed: SessionQuestion[]
}

export interface SessionState {
  /** 出した問題（今の問題まで）。ステージの バトルでは 答えるたびに 1問ずつ ふえる */
  questions: SessionQuestion[]
  index: number
  phase: Phase
  answers: SessionAnswer[]
  /** この回数 まちがえると こちらが たおれる（なければ 何回でも） */
  maxMisses: number | null
  /** こちらが たおれて 途中で おわった（やられた…） */
  knockedOut: boolean
  /** うけた こうげきの 数（回復で へる。maxMisses に なると やられる） */
  damage: number
  /** なぞり練習で 回復した 回数 */
  heals: number
  /** まちがえたら なぞり練習を はさむ（書きバトル） */
  practiceOnMiss: boolean
  /** ステージの バトル（なければ questions を じゅんに 出して おわる） */
  battle: BattleQueue | null
}
export type SessionAction =
  | { type: 'answer'; given: string; correct: boolean }
  /** index があれば、その問題の feedback のときだけ すすむ（自動の つぎへ が おくれて来ても とばさない） */
  | { type: 'next'; index?: number }
  /** なぞり練習の けっか。clean（1回も まちがえず・てつだいなし）なら 回復 */
  | { type: 'practiced'; clean: boolean }

export interface SessionOptions {
  /** あれば ステージの バトル: この数 正解すると 敵を たおす */
  hitsToWin?: number
  /** ステージの バトルの 問題の数の 上限（既定 30） */
  maxQuestions?: number
  /** まちがえたら なぞり練習を はさむ */
  practiceOnMiss?: boolean
}

/**
 * バトルの 問題の数の 上限: 倒すのに 要る 正解（さいだい 15）＋ 耐えられる ミス（さいだい 7）。
 * なぞり練習で 回復した ぶんだけ のばす（ただし BATTLE_QUESTIONS_HARD_CAP まで）
 */
export const MAX_BATTLE_QUESTIONS = 15 + 7
export const BATTLE_QUESTIONS_HARD_CAP = 40

const capOf = (s: SessionState, b: BattleQueue) => Math.min(b.maxQuestions + s.heals, BATTLE_QUESTIONS_HARD_CAP)

/** maxMisses: こちらが 耐えられる まちがいの数（battleNumbers の toFaint）。なければ 途中で おわらない */
export function startSession(
  questions: SessionQuestion[],
  maxMisses: number | null = null,
  opts: SessionOptions = {},
): SessionState {
  const base = {
    index: 0,
    answers: [],
    maxMisses,
    knockedOut: false,
    damage: 0,
    heals: 0,
    practiceOnMiss: opts.practiceOnMiss ?? false,
  }
  if (opts.hitsToWin !== undefined && questions.length > 0) {
    return {
      ...base,
      questions: [questions[0]],
      phase: 'asking',
      battle: {
        pool: questions,
        hitsToWin: opts.hitsToWin,
        maxQuestions: opts.maxQuestions ?? MAX_BATTLE_QUESTIONS,
        rest: questions.slice(1),
        missed: [],
      },
    }
  }
  return { ...base, questions, phase: questions.length === 0 ? 'finished' : 'asking', battle: null }
}

const correctOf = (s: SessionState) => s.answers.filter((x) => x.correct).length

/** つぎの 巡の 問題: この巡で まちがえた字（なければ ぜんぶ）。同じ字が つづかないよう、あいだに 別の字を はさむ */
function nextRound(b: BattleQueue, last: SessionQuestion): SessionQuestion[] {
  const round = b.missed.length > 0 ? b.missed : b.pool
  if (round[0].example.char !== last.example.char) return round
  const other = round.find((q) => q.example.char !== last.example.char)
  if (other) return [other, ...round.filter((q) => q !== other)]
  const filler = b.pool.find((q) => q.example.char !== last.example.char)
  return filler ? [filler, ...round] : round
}

/** つぎの 問題へ（なければ おわり） */
function advance(s: SessionState): SessionState {
  const b = s.battle
  if (!b) {
    const next = s.index + 1
    if (next >= s.questions.length) return { ...s, phase: 'finished' }
    return { ...s, index: next, phase: 'asking' }
  }
  if (correctOf(s) >= b.hitsToWin || s.questions.length >= capOf(s, b)) return { ...s, phase: 'finished' }
  let rest = b.rest
  let missed = b.missed
  if (rest.length === 0) {
    rest = nextRound(b, s.questions[s.index])
    missed = []
  }
  return {
    ...s,
    questions: [...s.questions, rest[0]],
    index: s.index + 1,
    phase: 'asking',
    battle: { ...b, rest: rest.slice(1), missed },
  }
}

export function sessionReducer(s: SessionState, a: SessionAction): SessionState {
  if (a.type === 'answer') {
    if (s.phase !== 'asking') return s
    const q = s.questions[s.index]
    const answer: SessionAnswer = {
      questionId: q.questionId,
      char: q.example.char,
      given: a.given,
      correct: a.correct,
    }
    const answers = [...s.answers, answer]
    const damage = a.correct ? s.damage : s.damage + 1
    const battle =
      s.battle && !a.correct && !s.battle.missed.some((m) => m.example.char === q.example.char)
        ? { ...s.battle, missed: [...s.battle.missed, q] }
        : s.battle
    // HP が 0 になったら、のこりの問題は出さずに すぐ おわる
    if (!a.correct && s.maxMisses !== null && damage >= s.maxMisses) {
      return { ...s, phase: 'finished', answers, damage, battle, knockedOut: true }
    }
    return { ...s, phase: 'feedback', answers, damage, battle }
  }
  if (a.type === 'practiced') {
    if (s.phase !== 'practice') return s
    const healed = a.clean ? { damage: Math.max(0, s.damage - 1), heals: s.heals + 1 } : {}
    return advance({ ...s, ...healed })
  }
  if (s.phase !== 'feedback') return s
  if (a.index !== undefined && a.index !== s.index) return s
  const last = s.answers[s.answers.length - 1]
  // もう おわる（たおした・問題の上限・さいごの問題）なら 練習は はさまない
  const ending = s.battle
    ? correctOf(s) >= s.battle.hitsToWin || s.questions.length >= capOf(s, s.battle)
    : s.index + 1 >= s.questions.length
  if (s.practiceOnMiss && last && !last.correct && !ending) return { ...s, phase: 'practice' }
  return advance(s)
}

/** 正解の数 / 答えた数（ステージの バトルの「せいかい ○もん / ○もん」） */
export function correctCountOf(s: SessionState): { correct: number; answered: number } {
  return { correct: correctOf(s), answered: s.answers.length }
}

/** 正解数×10 / 問題数×10 */
export function scoreOf(s: SessionState): { score: number; max: number } {
  return { score: s.answers.filter((x) => x.correct).length * 10, max: s.questions.length * 10 }
}

/** 100点満点（ボス。字数が10でなくても、全問正解のときだけ100点） */
export function percentScoreOf(s: SessionState): { score: number; max: number } {
  const n = s.questions.length
  const correct = s.answers.filter((x) => x.correct).length
  if (n === 0) return { score: 0, max: 100 }
  const score = correct === n ? 100 : Math.min(99, Math.round((correct * 100) / n))
  return { score, max: 100 }
}
