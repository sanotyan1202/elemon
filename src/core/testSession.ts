import type { Example, QuestionType } from './types'

/** 書きテストでは choices は空（計画2） */
export interface SessionQuestion {
  questionId: string
  example: Example
  choices: string[]
  /** 読み・書きのどちらか。なければテストの種類（読み/書きを混ぜるテスト用） */
  type?: QuestionType
}
export type Phase = 'asking' | 'feedback' | 'finished'
export interface SessionAnswer {
  questionId: string
  char: string
  given: string
  correct: boolean
}
export interface SessionState {
  questions: SessionQuestion[]
  index: number
  phase: Phase
  answers: SessionAnswer[]
  /** この回数 まちがえると こちらが たおれる（なければ 何回でも） */
  maxMisses: number | null
  /** こちらが たおれて 途中で おわった（やられた…） */
  knockedOut: boolean
}
export type SessionAction =
  | { type: 'answer'; given: string; correct: boolean }
  /** index があれば、その問題の feedback のときだけ すすむ（自動の つぎへ が おくれて来ても とばさない） */
  | { type: 'next'; index?: number }

/** maxMisses: こちらが 耐えられる まちがいの数（hitsToFaint）。なければ 途中で おわらない */
export function startSession(questions: SessionQuestion[], maxMisses: number | null = null): SessionState {
  return {
    questions,
    index: 0,
    phase: questions.length === 0 ? 'finished' : 'asking',
    answers: [],
    maxMisses,
    knockedOut: false,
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
    // HP が 0 になったら、のこりの問題は出さずに すぐ おわる
    const misses = answers.filter((x) => !x.correct).length
    if (!a.correct && s.maxMisses !== null && misses >= s.maxMisses) {
      return { ...s, phase: 'finished', answers, knockedOut: true }
    }
    return { ...s, phase: 'feedback', answers }
  }
  if (s.phase !== 'feedback') return s
  if (a.index !== undefined && a.index !== s.index) return s
  const next = s.index + 1
  if (next >= s.questions.length) return { ...s, phase: 'finished' }
  return { ...s, index: next, phase: 'asking' }
}

/** 正解数×10 / 問題数×10 */
export function scoreOf(s: SessionState): { score: number; max: number } {
  return { score: s.answers.filter((x) => x.correct).length * 10, max: s.questions.length * 10 }
}

/** 100点満点（ステージのテスト。字数が10でなくても、全問正解のときだけ100点） */
export function percentScoreOf(s: SessionState): { score: number; max: number } {
  const n = s.questions.length
  const correct = s.answers.filter((x) => x.correct).length
  if (n === 0) return { score: 0, max: 100 }
  const score = correct === n ? 100 : Math.min(99, Math.round((correct * 100) / n))
  return { score, max: 100 }
}
