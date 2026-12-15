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
}
export type SessionAction =
  | { type: 'answer'; given: string; correct: boolean }
  /** index があれば、その問題の feedback のときだけ すすむ（自動の つぎへ が おくれて来ても とばさない） */
  | { type: 'next'; index?: number }

export function startSession(questions: SessionQuestion[]): SessionState {
  return { questions, index: 0, phase: questions.length === 0 ? 'finished' : 'asking', answers: [] }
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
    return { ...s, phase: 'feedback', answers: [...s.answers, answer] }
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
