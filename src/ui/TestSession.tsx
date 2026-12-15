import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { areaOf } from '../core/art'
import { makeReadingChoices } from '../core/choices'
import { judge, type JudgeResult } from '../core/handwriting/judge'
import { answerReading } from '../core/reading'
import { levelOfExp } from '../core/growth'
import { hitsToFaint, type Species } from '../core/monster'
import { toDisplayParts } from '../core/sentence'
import { enemyLevelOf } from '../core/stages'
import type { Point, StrokeSet } from '../core/strokes'
import type { SessionAnswer, SessionQuestion, SessionState } from '../core/testSession'
import { questionId, type Grade, type QuestionType } from '../core/types'
import { useApp } from './AppContext'
import { HandwritingFeedback } from './HandwritingFeedback'
import { HandwritingPad } from './HandwritingPad'
import { prefersReducedMotion } from './motion'
import { SentenceView } from './SentenceView'
import { RARE_INTRO_MS, RARE_INTRO_REDUCED_MS, TestBattle, useTestEnemy } from './TestBattle'
import { CompanionSelect, type Companion } from './screens/CompanionSelect'
import { useMonster } from './useMonster'
import { useBgm } from './useSound'
import { useStrokes } from './useStrokes'
import { questionType, useTestQuestions, useTestRunner, type PickFn, type TestMode } from './useTestRunner'
import TestResult from './screens/TestResult'

export interface BackLink {
  to: string
  label: string
}

export function Notice({ back, children }: { back: BackLink; children: string }) {
  return (
    <main className="screen">
      <Link className="back" to={back.to}>{back.label}</Link>
      <p className="notice">{children}</p>
    </main>
  )
}

/** 正解のあと 自動で つぎへ すすむまで（ms）。うごきを へらす設定なら みじかく */
export const AUTO_NEXT_MS = 1200
export const AUTO_NEXT_REDUCED_MS = 600
/** やられたあと、結果画面へ うつるまで（ms） */
export const KO_SHOW_MS = 1500
export const KO_SHOW_REDUCED_MS = 700

export const Loading =() => <main className="screen"><p>よみこみちゅう…</p></main>

interface LoaderProps {
  grade: Grade
  type: QuestionType
  back: BackLink
  /** 出題の選び方（なければ 苦手度の重みつき） */
  pick?: PickFn
  /** 問題がそろったら表示する。書きテストなら strokes もある */
  children: (questions: SessionQuestion[], strokes: StrokeSet | null) => ReactNode
}

/** 問題を作るまでの読み込み（書きテストは線データも）。失敗・0問なら知らせる。 */
export function TestLoader(props: LoaderProps) {
  return props.type === 'write' ? <StrokeGate {...props} /> : <QuestionLoader {...props} strokes={null} />
}

function StrokeGate(props: LoaderProps) {
  const { strokes, failed, loading } = useStrokes(props.grade)
  if (loading) return <Loading />
  if (failed || !strokes) return <Notice back={props.back}>もんだいを よみこめなかったよ</Notice>
  return <QuestionLoader {...props} strokes={strokes} />
}

function QuestionLoader({ grade, type, back, pick, strokes, children }: LoaderProps & { strokes: StrokeSet | null }) {
  const { rng } = useApp()
  const { questions, failed } = useTestQuestions(
    grade,
    type,
    (example, data) => ({
      questionId: questionId(example.id, type),
      example,
      choices: type === 'read' ? makeReadingChoices(example, data.kanji, rng) : [],
    }),
    // 書きは線データのある字だけ
    type === 'write' ? (example) => !!strokes && example.char in strokes : undefined,
    pick,
  )

  if (failed) return <Notice back={back}>もんだいを よみこめなかったよ</Notice>
  if (!questions) return <Loading />
  if (questions.length === 0) return <Notice back={back}>もんだいが まだ ないよ</Notice>
  return <>{children(questions, strokes)}</>
}

interface SessionProps {
  grade: Grade
  /** テストの種類（記録とステージの点数に使う）。問題ごとの type がなければこれ */
  type: QuestionType
  questions: SessionQuestion[]
  /** 書きの問題があるときに要る */
  strokes: StrokeSet | null
  mode: TestMode
  /** 敵をたおすのに要る正解数 */
  hits: number
  back: BackLink
  /** 結果画面の「もういちど」 */
  onRetry: () => void
}

/** テスト1回ぶん: 連れていく子を選ぶ → 戦いの場面・問題 → 結果画面 */
export function TestSession(props: SessionProps) {
  const [companion, setCompanion] = useState<Companion | null>(null)
  // 最初に えらんだ子で 会える レアモンスターが きまる
  const { profile } = useMonster()
  if (!companion) return <CompanionSelect back={props.back} onStart={setCompanion} />
  if (profile === undefined) return <Loading />
  return <TestRun {...props} companion={companion} starter={profile?.species ?? null} />
}

function TestRun({
  grade,
  type,
  questions,
  strokes,
  mode,
  hits,
  back,
  onRetry,
  companion,
  starter,
}: SessionProps & { companion: Companion; starter: Species | null }) {
  const { stages, art, sound } = useApp()
  const boss = mode.kind === 'boss'
  const background = areaOf(art, grade)?.battleBg ?? null
  const enemy = useTestEnemy(grade, boss, starter)
  // レアモンスター あらわる！ を 少し 見せてから もんだいへ（音は 1回だけ）
  const [rareIntro, setRareIntro] = useState(enemy.rare)
  const rarePlayed = useRef(false)
  useEffect(() => {
    if (!enemy.rare) return
    if (!rarePlayed.current) {
      rarePlayed.current = true
      sound.playSe('rare')
    }
    const t = setTimeout(() => setRareIntro(false), prefersReducedMotion() ? RARE_INTRO_REDUCED_MS : RARE_INTRO_MS)
    return () => clearTimeout(t)
  }, [enemy.rare, sound])
  // 敵のレベルは ステージ・ボスで きまる。こちらの つよさ（耐えられる まちがいの数）は レベルの差で
  const enemyLevel = enemyLevelOf(stages, mode.kind === 'boss' ? mode.bossId : mode.stageId) ?? 1
  const toFaint = hitsToFaint(levelOfExp(companion.exp), enemyLevel)
  const { state, answer, next, nextFrom, saveFailed, score, report } = useTestRunner(grade, type, questions, mode, {
    companionId: companion.creature.id,
    enemyId: enemy.creature?.id ?? null,
    hits,
    toFaint,
  })
  // やられたら、たおれる ところを 少し 見せてから 結果へ
  const knockedOut = state.phase === 'finished' && state.knockedOut
  const [koShown, setKoShown] = useState(false)
  useEffect(() => {
    if (!knockedOut) return
    const t = setTimeout(() => setKoShown(true), prefersReducedMotion() ? KO_SHOW_REDUCED_MS : KO_SHOW_MS)
    return () => clearTimeout(t)
  }, [knockedOut])
  const showResult = state.phase === 'finished' && (!knockedOut || koShown)
  useBgm(showResult ? undefined : knockedOut ? null : boss ? 'boss' : 'battle')

  // 正解なら、〇 と こうげきを 見せてから 自動で つぎへ（まちがいは せいかいを 読めるよう ボタンを まつ）
  const last = state.answers[state.answers.length - 1]
  const autoFrom = state.phase === 'feedback' && last?.correct ? state.index : null
  useEffect(() => {
    if (autoFrom === null) return
    const t = setTimeout(() => nextFrom(autoFrom), prefersReducedMotion() ? AUTO_NEXT_REDUCED_MS : AUTO_NEXT_MS)
    return () => clearTimeout(t)
    // nextFrom は dispatch だけなので 毎回 同じ はたらき。問題が かわったときだけ やりなおす
  }, [autoFrom])

  if (showResult) {
    return (
      <TestResult
        state={state}
        score={score}
        saveFailed={saveFailed}
        companion={companion}
        enemy={enemy.art}
        hits={hits}
        report={report}
        onRetry={onRetry}
        back={back}
        boss={boss}
        background={background}
        rare={enemy.rare}
      />
    )
  }

  const q = state.questions[state.index]
  const qType = questionType(q, type)

  return (
    <main className="screen">
      <div className="test-head">
        <Link className="back" to={back.to}>{back.label}</Link>
        <p className="progress">{state.index + 1} / {state.questions.length} もんめ</p>
      </div>
      <TestBattle
        companion={companion}
        enemy={enemy.art}
        answers={state.answers}
        phase={state.phase}
        hits={hits}
        enemyLevel={enemyLevel}
        toFaint={toFaint}
        boss={boss}
        background={background}
        rare={enemy.rare}
        rareIntro={rareIntro}
      />
      {/* もんだいは 場面の 下の カードに */}
      <section
        className={`quiz-card quiz-card--${knockedOut ? 'ko' : qType}${rareIntro ? ' quiz-card--waiting' : ''}`}
        inert={rareIntro}
      >
        {knockedOut ? (
          <p className="ko-text" role="status">やられた…</p>
        ) : qType === 'read' ? (
          <ReadQuestion grade={grade} q={q} state={state} answer={answer} next={next} />
        ) : strokes?.[q.example.char] ? (
          <WriteQuestion key={state.index} grade={grade} q={q} state={state} strokes={strokes} answer={answer} next={next} />
        ) : (
          <p className="notice">かきかたの てほんが ないよ</p>
        )}
      </section>
    </main>
  )
}

interface QuestionProps {
  grade: Grade
  q: SessionQuestion
  state: SessionState
  answer(given: string, correct: boolean): void
  next(): void
}

const lastAnswer = (s: SessionState): SessionAnswer | undefined => s.answers[s.answers.length - 1]

function ReadQuestion({ grade, q, state, answer, next }: QuestionProps) {
  const { gradeMap } = useApp()
  const correctReading = answerReading(q.example)
  const last = lastAnswer(state)
  const given = state.phase === 'feedback' && last ? last.given : null

  return (
    <>
      <SentenceView parts={toDisplayParts(q.example, 'read', grade, gradeMap)} />
      <p>この かんじの よみは？</p>
      <div className="choices">
        {q.choices.map((c) => {
          let cls = 'btn choice'
          if (given !== null) {
            if (c === correctReading) cls += ' correct'
            else if (c === given) cls += ' wrong'
          }
          return (
            <button
              key={c}
              type="button"
              className={cls}
              disabled={state.phase !== 'asking'}
              onClick={() => answer(c, c === correctReading)}
            >
              {c}
            </button>
          )
        })}
      </div>
      {state.phase === 'feedback' && last && (
        <div className="feedback" role="status">
          {last.correct ? <p className="ok">〇 せいかい！</p> : <p className="ng">✕ ざんねん</p>}
          <p>せいかいは「{correctReading}」</p>
          <button type="button" className="btn primary" onClick={next}>
            つぎへ
          </button>
        </div>
      )}
    </>
  )
}

function WriteQuestion({ grade, q, state, strokes, answer, next }: QuestionProps & { strokes: StrokeSet }) {
  const { gradeMap } = useApp()
  const [attempt, setAttempt] = useState<{ drawn: Point[][]; result: JudgeResult } | null>(null)
  const model = strokes[q.example.char]
  const feedback = state.phase === 'feedback' ? attempt : null

  const submit = (drawn: Point[][]) => {
    if (state.phase !== 'asking') return
    const result = judge(drawn, model.pts)
    setAttempt({ drawn, result })
    answer('', result.ok)
  }

  return (
    <>
      <SentenceView parts={toDisplayParts(q.example, 'write', grade, gradeMap)} />
      <p>（ ）の かんじを かこう</p>
      {feedback ? (
        <HandwritingFeedback
          result={feedback.result}
          okText="〇 せいかい！"
          ngText="✕ ざんねん"
          model={model}
          drawn={feedback.drawn}
          answer={q.example.char}
        >
          <button type="button" className="btn primary" onClick={next}>
            つぎへ
          </button>
        </HandwritingFeedback>
      ) : (
        <HandwritingPad compact disabled={state.phase !== 'asking'} onSubmit={submit} />
      )}
    </>
  )
}
