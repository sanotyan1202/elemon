import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { areaOf, baseStatsOf, bossOf, rareEnemyFor, stageEnemyPool, type ArtManifest, type Creature } from '../core/art'
import { BATTLE_ART_WAIT_MS, battleArtUrls, waitAtMost } from '../core/artCache'
import type { GradeStages } from '../core/stages'
import { useWarmArt } from './useArtWarm'
import type { JudgeResult } from '../core/handwriting/judge'
import { judgeWriting } from '../core/handwriting/order'
import { shuffle } from '../core/random'
import { answerReading } from '../core/reading'
import { levelOfExp } from '../core/growth'
import { battleNumbers, healSize, shownStats, statsAt, type Species } from '../core/monster'
import { toDisplayParts } from '../core/sentence'
import { enemyLevelOf } from '../core/stages'
import type { KanjiStrokes, Point, StrokeSet } from '../core/strokes'
import type { SessionAnswer, SessionQuestion, SessionState } from '../core/testSession'
import type { Grade, QuestionType } from '../core/types'
import { useApp } from './AppContext'
import { HandwritingFeedback } from './HandwritingFeedback'
import { HandwritingPad } from './HandwritingPad'
import { useKanjiText } from './KanjiText'
import { questionKindName } from './labels'
import { prefersReducedMotion } from './motion'
import { SentenceView } from './SentenceView'
import { TracePad, type TraceReport } from './TracePad'
import { RARE_INTRO_MS, RARE_INTRO_REDUCED_MS, TestBattle, useTestEnemy } from './TestBattle'
import { CompanionSelect, type Companion } from './screens/CompanionSelect'
import { useMonster } from './useMonster'
import { useBgm } from './useSound'
import { questionType, useTestRunner, type TestMode } from './useTestRunner'
import TestResult from './screens/TestResult'

export interface BackLink {
  to: string
  label: string
}

export function Notice({ back, children }: { back: BackLink; children: string }) {
  const t = useKanjiText()
  return (
    <main className="screen">
      <Link className="back" to={back.to}>{t(back.label)}</Link>
      <p className="notice">{t(children)}</p>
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

interface SessionProps {
  grade: Grade
  /**
   * テスト記録の type（サーバーの 表は 'read' か 'write' だけ）。よみと かきが まざる バトル（ステージ・ボス）は
   * 'read' を 入れ、問題ごとの 種類は q.type（記録の items の questionId の うしろにも ある）
   */
  type: QuestionType
  questions: SessionQuestion[]
  /** 書きの問題があるときに要る */
  strokes: StrokeSet | null
  mode: TestMode
  back: BackLink
  /** 結果画面の「もういちど」 */
  onRetry: () => void
}

/** テスト1回ぶん: 連れていく子を選ぶ → 戦いの場面・問題 → 結果画面 */
export function TestSession(props: SessionProps) {
  const { art, stages, warmArt } = useApp()
  const [companion, setCompanion] = useState<Companion | null>(null)
  // 最初に えらんだ子で 会える レアモンスターが きまる
  const { profile } = useMonster()
  const starter = profile?.species ?? null
  // 出うる 敵と 背景の 絵を 子を えらんでいる あいだに 読んでおく。はじめる ときは すこしだけ まつ
  const { grade, mode } = props
  const urls = useMemo(() => {
    if (profile === undefined) return []
    const candidates =
      mode.kind === 'boss'
        ? [bossOf(art, grade)]
        : [...enemyPoolOf(art, stages, grade, mode), rareEnemyFor(art, starter, grade)]
    return battleArtUrls(art, grade, candidates)
  }, [art, stages, grade, mode, profile, starter])
  useWarmArt(urls)
  const urlsKey = urls.join('\n')
  const [artReady, setArtReady] = useState(!warmArt)
  useEffect(() => {
    if (!companion || artReady || !warmArt || profile === undefined) return
    let cancelled = false
    void waitAtMost(warmArt(urlsKey ? urlsKey.split('\n') : [], { first: true }), BATTLE_ART_WAIT_MS).then(() => {
      if (!cancelled) setArtReady(true)
    })
    return () => {
      cancelled = true
    }
  }, [companion, artReady, warmArt, urlsKey, profile])
  if (!companion) return <CompanionSelect back={props.back} onStart={setCompanion} />
  if (profile === undefined || !artReady) return <Loading />
  return <TestRun {...props} companion={companion} starter={starter} />
}

/** ステージの バトルで 出る敵（その ステージの くみの 敵、2〜3 種類）。ボスなら 空 */
function enemyPoolOf(art: ArtManifest, stages: GradeStages[], grade: Grade, mode: TestMode): Creature[] {
  if (mode.kind !== 'stage') return []
  const g = stages.find((x) => x.stages.some((s) => s.id === mode.stageId))
  const s = g?.stages.find((x) => x.id === mode.stageId)
  return g && s ? stageEnemyPool(art, grade, s.index, g.stages.length) : []
}

function TestRun({
  grade,
  type,
  questions,
  strokes,
  mode,
  back,
  onRetry,
  companion,
  starter,
}: SessionProps & { companion: Companion; starter: Species | null }) {
  const { stages, art, sound, store } = useApp()
  const boss = mode.kind === 'boss'
  const background = areaOf(art, grade)?.battleBg ?? null
  // ステージの バトルで 出る敵（その ステージの くみの 敵）の 中から
  const [pool] = useState(() => enemyPoolOf(art, stages, grade, mode))
  const enemy = useTestEnemy(grade, boss, starter, pool)
  // 敵として 出たら「であった」（ずかんで グレーの すがた）。いろちがいは なかまに した ときに はじめて 見えるので ここでは 記録しない
  const metId = enemy.creature?.id ?? null
  useEffect(() => {
    if (metId) store.markMet(metId, Date.now()).catch((e) => console.warn('failed to record the met creature', e))
  }, [store, metId])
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
  // こうげき・たいりょく（種類ごとの Lv.1 の値 × レベルの のび）で、倒すのに 要る 正解と 耐えられる ミスが きまる
  const playerStats = statsAt(baseStatsOf(companion.creature), levelOfExp(companion.exp))
  const enemyStats = statsAt(baseStatsOf(enemy.creature), enemyLevel)
  const { hits, toFaint } = battleNumbers(playerStats, enemyStats)
  const playerMaxHp = shownStats(playerStats).hp
  const enemyMaxHp = shownStats(enemyStats).hp
  // なぞり練習の 回復は 敵の こうげき 半分（2回で ミス 1回ぶん）
  const healHp = healSize(playerMaxHp, toFaint)
  const t = useKanjiText()
  const { state, answer, next, nextFrom, practiced, saveFailed, tally, report } = useTestRunner(grade, type, questions, mode, {
    companionId: companion.creature.id,
    enemyId: enemy.creature?.id ?? null,
    hits,
    toFaint,
    companionLevel: levelOfExp(companion.exp),
    enemyLevel,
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
        tally={tally}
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
        <Link className="back" to={back.to}>{t(back.label)}</Link>
        <p className="progress">
          {/* 敵を たおすまで つづくので、ぜんぶの 数は 出さない */}
          {t(`${state.index + 1} {問目|もんめ}`)}
          {/* いまの 問題が よみか かきか（なぞり練習・やられた ときは 出さない） */}
          {!knockedOut && state.phase !== 'practice' && (
            <span className={`q-kind q-kind--${qType}`}>{t(questionKindName(qType))}</span>
          )}
        </p>
      </div>
      <TestBattle
        companion={companion}
        enemy={enemy.art}
        answers={state.answers}
        phase={state.phase}
        hits={hits}
        enemyLevel={enemyLevel}
        toFaint={toFaint}
        playerMaxHp={playerMaxHp}
        enemyMaxHp={enemyMaxHp}
        damage={state.damage}
        heals={state.heals}
        boss={boss}
        background={background}
        rare={enemy.rare}
        rareIntro={rareIntro}
      />
      {/* もんだいは 場面の 下の カードに */}
      <section
        className={`quiz-card quiz-card--${knockedOut ? 'ko' : state.phase === 'practice' ? 'practice' : qType}${rareIntro ? ' quiz-card--waiting' : ''}`}
        inert={rareIntro}
      >
        {knockedOut ? (
          <p className="ko-text" role="status">やられた…</p>
        ) : state.phase === 'practice' ? (
          strokes?.[q.example.char] ? (
            <HealPractice
              key={state.index}
              char={q.example.char}
              model={strokes[q.example.char]}
              heal={healHp}
              onDone={practiced}
            />
          ) : (
            <SkipPractice onDone={practiced} />
          )
        ) : qType === 'read' ? (
          <ReadQuestion key={state.index} grade={grade} q={q} state={state} answer={answer} next={next} />
        ) : strokes?.[q.example.char] ? (
          <WriteQuestion key={state.index} grade={grade} q={q} state={state} strokes={strokes} answer={answer} next={next} />
        ) : (
          <p className="notice">{t('{書き方|かきかた}の {手本|てほん}が ないよ')}</p>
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
  const { gradeMap, rng } = useApp()
  // もう一度 出た 問題は、こたえの ならびを まぜなおす（場所で おぼえないように）
  const [choices] = useState(() =>
    state.questions.slice(0, state.index).some((x) => x.questionId === q.questionId) ? shuffle(q.choices, rng) : q.choices,
  )
  const correctReading = answerReading(q.example)
  const last = lastAnswer(state)
  const given = state.phase === 'feedback' && last ? last.given : null
  const t = useKanjiText()

  return (
    <>
      <SentenceView parts={toDisplayParts(q.example, 'read', grade, gradeMap)} />
      <p>{t('この {漢字|かんじ}の {読|よ}みは？')}</p>
      <div className="choices">
        {choices.map((c) => {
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
          {last.correct ? <p className="ok">{t('〇 {正解|せいかい}！')}</p> : <p className="ng">{t('✕ {残念|ざんねん}')}</p>}
          <p>{t(`{正解|せいかい}は「${correctReading}」`)}</p>
          <button type="button" className="btn primary" onClick={next}>
            {t('{次|つぎ}へ')}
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
  const t = useKanjiText()

  const submit = (drawn: Point[][]) => {
    if (state.phase !== 'asking') return
    // 形が 合っていても 書き順・線の向きが ちがえば ✕
    const result = judgeWriting(drawn, model)
    setAttempt({ drawn, result })
    answer('', result.ok)
  }

  return (
    <>
      <SentenceView parts={toDisplayParts(q.example, 'write', grade, gradeMap)} />
      <p>{t('（ ）の {漢字|かんじ}を {書|か}こう')}</p>
      {feedback ? (
        <HandwritingFeedback
          result={feedback.result}
          okText="〇 {正解|せいかい}！"
          ngText="✕ {残念|ざんねん}"
          model={model}
          drawn={feedback.drawn}
          answer={q.example.char}
        >
          <button type="button" className="btn primary" onClick={next}>
            {t('{次|つぎ}へ')}
          </button>
        </HandwritingFeedback>
      ) : (
        <HandwritingPad compact disabled={state.phase !== 'asking'} onSubmit={submit} />
      )}
    </>
  )
}

/** なぞり練習の けっかを 見せる 時間（ms）。そのあと つぎの 問題へ */
export const HEAL_SHOW_MS = 1200
export const HEAL_SHOW_REDUCED_MS = 600

/**
 * 書く問題で まちがえた字の なぞり練習（書き順つきの なぞり）。1回も まちがえずに（てつだいなしで）なぞれたら HP が 回復。
 * 正解の数・経験値・なかまに なる確率には 数えない
 */
function HealPractice({
  char,
  model,
  heal,
  onDone,
}: {
  char: string
  model: KanjiStrokes
  /** 回復する HP（見せる数字） */
  heal: number
  onDone(clean: boolean): void
}) {
  const { sound } = useApp()
  const [clean, setClean] = useState<boolean | null>(null)
  const t = useKanjiText()
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone
  useEffect(() => {
    if (clean === null) return
    const t = setTimeout(() => onDoneRef.current(clean), prefersReducedMotion() ? HEAL_SHOW_REDUCED_MS : HEAL_SHOW_MS)
    return () => clearTimeout(t)
  }, [clean])
  const done = (r: TraceReport) => {
    if (clean !== null) return
    const ok = r.mistakes === 0 && !r.assisted
    if (ok) sound.playSe('powerUp')
    setClean(ok)
  }
  return (
    <div className="heal-practice">
      <p className="heal-practice__title">
        <span className="heal-practice__char">{char}</span>
        {t(`を なぞって {回復|かいふく}！（まちがえずに なぞると HP +${heal}）`)}
      </p>
      <TracePad model={model} onDone={done} compact />
      {clean !== null && (
        <p className={clean ? 'heal-practice__say ok' : 'heal-practice__say ng'} role="status">
          {clean ? t(`{回復|かいふく}！ HP +${heal}`) : t('おしい！ {回復|かいふく} できなかった')}
        </p>
      )}
    </div>
  )
}

/** 手本が ない字は 練習を とばす（回復なし） */
function SkipPractice({ onDone }: { onDone(clean: boolean): void }) {
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone
  useEffect(() => {
    onDoneRef.current(false)
  }, [])
  return null
}
