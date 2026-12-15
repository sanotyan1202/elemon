import { FAINT_MAX, HEAL_UNITS, HIT_UNITS, HITS_MAX } from './monster'
import type { Example, QuestionType } from './types'

/** 書きテストでは choices は空（計画2） */
export interface SessionQuestion {
  questionId: string
  example: Example
  choices: string[]
  /** 読み・書きのどちらか。なければテストの種類（読み/書きを混ぜるテスト用） */
  type?: QuestionType
}
/** practice: 書く問題で まちがえた字の なぞり練習（つぎの 問題の前） */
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
  /**
   * うけた ダメージ（「敵の こうげき 半分」の 単位。ミス 1回 = HIT_UNITS、回復 1回で HEAL_UNITS へる）。
   * maxMisses × HIT_UNITS に なると やられる
   */
  damage: number
  /** なぞり練習で 回復した 回数 */
  heals: number
  /** 書く問題（type が 'read' でない問題）で まちがえたら なぞり練習を はさむ（ステージの バトル・ボス） */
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
  /** 書く問題で まちがえたら なぞり練習を はさむ */
  practiceOnMiss?: boolean
}

/**
 * バトルの 問題の数の 上限: 倒すのに 要る 正解（さいだい HITS_MAX）＋ 耐えられる ミス（さいだい FAINT_MAX）。
 * なぞり練習で 回復した ぶんだけ のばす（ただし BATTLE_QUESTIONS_HARD_CAP まで）
 */
export const MAX_BATTLE_QUESTIONS = HITS_MAX + FAINT_MAX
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

/**
 * つぎの 巡の 問題: この巡で まちがえた問題（なければ ぜんぶ）。同じ問題（questionId）が つづかないよう、
 * あいだに 別の問題を はさむ（ステージは 1字1問なので「同じ字が つづかない」と 同じ）
 */
function nextRound(b: BattleQueue, last: SessionQuestion): SessionQuestion[] {
  const round = b.missed.length > 0 ? b.missed : b.pool
  if (round[0].questionId !== last.questionId) return round
  const other = round.find((q) => q.questionId !== last.questionId)
  if (other) return [other, ...round.filter((q) => q !== other)]
  const filler = b.pool.find((q) => q.questionId !== last.questionId)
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
    const damage = a.correct ? s.damage : s.damage + HIT_UNITS
    // まちがえた問題は questionId で おぼえる（ボスでは 同じ字の よみと かきは べつの問題）
    const battle =
      s.battle && !a.correct && !s.battle.missed.some((m) => m.questionId === q.questionId)
        ? { ...s.battle, missed: [...s.battle.missed, q] }
        : s.battle
    // HP が 0 になったら、のこりの問題は出さずに すぐ おわる
    if (!a.correct && s.maxMisses !== null && damage >= s.maxMisses * HIT_UNITS) {
      return { ...s, phase: 'finished', answers, damage, battle, knockedOut: true }
    }
    return { ...s, phase: 'feedback', answers, damage, battle }
  }
  if (a.type === 'practiced') {
    if (s.phase !== 'practice') return s
    // 回復は 敵の こうげき 半分（2回で ミス 1回ぶん）。さいだいHP は こえない
    const healed = a.clean ? { damage: Math.max(0, s.damage - HEAL_UNITS), heals: s.heals + 1 } : {}
    return advance({ ...s, ...healed })
  }
  if (s.phase !== 'feedback') return s
  if (a.index !== undefined && a.index !== s.index) return s
  const last = s.answers[s.answers.length - 1]
  // もう おわる（たおした・問題の上限・さいごの問題）なら 練習は はさまない
  const ending = s.battle
    ? correctOf(s) >= s.battle.hitsToWin || s.questions.length >= capOf(s, s.battle)
    : s.index + 1 >= s.questions.length
  // なぞり練習は 書く問題で まちがえたときだけ（よみの問題は type が 'read'）
  const missedWrite = last && !last.correct && s.questions[s.index].type !== 'read'
  if (s.practiceOnMiss && missedWrite && !ending) return { ...s, phase: 'practice' }
  return advance(s)
}

/**
 * よみと かきが まざった バトルの 出す順。reads・writes は それぞれ 字の順（まぜたあと）の 問題。
 * よみと かきを こうごに ならべ、かきの 字の順は 半分 ずらす（同じ字の よみと かきが ちかくに ならない）。
 * どちらかが なくなったら、のこりを うしろに つづける。readFirst で どちらから はじめるか
 */
export function mixReadWrite(reads: SessionQuestion[], writes: SessionQuestion[], readFirst: boolean): SessionQuestion[] {
  const shift = Math.floor(writes.length / 2)
  const ws = [...writes.slice(shift), ...writes.slice(0, shift)]
  const [a, b] = readFirst ? [reads, ws] : [ws, reads]
  const out: SessionQuestion[] = []
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (i < a.length) out.push(a[i])
    if (i < b.length) out.push(b[i])
  }
  return out
}
