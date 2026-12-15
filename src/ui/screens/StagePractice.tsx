import { useEffect, useRef, useState, type ComponentType, type CSSProperties } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { areaOf, creature, formArt } from '../../core/art'
import { formOf, practiceCleared, practiceExp, practiceKanjiExp, repeatExp } from '../../core/growth'
import { displayReading } from '../../core/reading'
import { toDisplayParts } from '../../core/sentence'
import { isStageLocked } from '../../core/roads'
import { findStage, type Stage } from '../../core/stages'
import { clearedSet, useStageProgress } from '../useStages'
import { useApp } from '../AppContext'
import { ExpBar } from '../ExpBar'
import { LABELS } from '../labels'
import { PowerUp } from '../PowerUp'
import { Feast, Training } from '../Training'
import { SentenceView } from '../SentenceView'
import { TracePad, type TracePadProps } from '../TracePad'
import { companionFacing } from './CompanionSelect'
import { useCreatures } from '../useCreatures'
import { useGradeData } from '../useGradeData'
import { useMonster } from '../useMonster'
import { useStrokes } from '../useStrokes'
import '../battle.css'
import './StagePractice.css'

export interface StagePracticeProps {
  /** なぞる部品。テストで差しかえる */
  Pad?: ComponentType<TracePadProps>
}

interface PracticeOutcome {
  /** この回で はじめて練習をクリアした */
  clearedNow: boolean
  /** 連れている子の経験値（入らなかった・入れられなかったら null） */
  growth: { expBefore: number; expAfter: number } | null
}

/** 結果の音（練習の結果の音のあと、ms） */
const PRACTICE_CLEAR_SE_AT = 1200
/** バーが のびきってから、進化の音まで */
const PRACTICE_EVOLVE_GAP = 200

/** 結果の段階。0〜3もじ(10もじ中)は1、4〜7は2、8〜10は3 */
export function tierOf(successes: number, total: number): 1 | 2 | 3 {
  const r = total > 0 ? successes / total : 0
  return r >= 0.8 ? 3 : r > 0.3 ? 2 : 1
}

export default function StagePractice({ Pad = TracePad }: StagePracticeProps) {
  const { stages } = useApp()
  const id = useParams().id ?? ''
  const progress = useStageProgress()
  const stage = findStage(stages, id)
  if (!stage) return <Navigate to="/stages" replace />
  if (!progress) return <main className="screen"><p>よみこみちゅう…</p></main>
  // まえの ステージが まだなら、ステージの詳細（いけないよ の案内）へ
  if (isStageLocked(stages, id, clearedSet(progress))) return <Navigate to={`/stages/${id}`} replace />
  return <Practice stage={stage} Pad={Pad} />
}

function Practice({ stage, Pad }: { stage: Stage; Pad: ComponentType<TracePadProps> }) {
  const { art, store, sound, gradeMap } = useApp()
  const { profile } = useMonster()
  const creatures = useCreatures()
  const { data, failed } = useGradeData(stage.grade)
  const { strokes, loading } = useStrokes(stage.grade)
  const [index, setIndex] = useState(0)
  const [results, setResults] = useState<boolean[]>([])
  // 今の字をなぞり終えたあとの結果（null ならまだ）
  const [current, setCurrent] = useState<boolean | null>(null)
  const [burst, setBurst] = useState(0)
  const [finished, setFinished] = useState(false)
  const [barDone, setBarDone] = useState(false)
  // 経験値・クリアの結果（記録中は null）
  const [outcome, setOutcome] = useState<PracticeOutcome | null>(null)
  const recording = useRef(false)
  const run = useRef(0)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])
  const later = (fn: () => void, ms: number) => timers.current.push(setTimeout(fn, ms))

  const back = <Link className="back" to={`/stages/${stage.id}`}>ステージへ</Link>
  // なかまの 場面の うしろは その学年の 戦いの 背景
  const sceneBg = areaOf(art, stage.grade)?.battleBg
  const sceneStyle = sceneBg ? ({ '--scene-bg': `url(${sceneBg})` } as CSSProperties) : undefined
  if (failed) {
    return (
      <main className="screen">
        {back}
        <p className="notice">かんじを よみこめなかったよ</p>
      </main>
    )
  }
  if (!profile || !data || loading) return <main className="screen"><p>よみこみちゅう…</p></main>

  // いま連れている子。決めていない・対応表にいないときは最初の1匹（Home と同じ）
  const rec = creatures?.records.find((r) => r.id === creatures.companionId)
  const picked = rec ? creature(art, rec.id) : null
  const c = picked ?? creature(art, profile.species)!
  const exp = picked && rec ? rec.exp : profile.exp
  const entry = formArt(c, formOf(c.forms.length, exp))
  const facing = companionFacing(c, entry)
  const total = stage.chars.length
  const successes = results.filter(Boolean).length

  const restart = () => {
    run.current += 1
    setOutcome(null)
    setIndex(0)
    setResults([])
    setCurrent(null)
    setFinished(false)
    setBarDone(false)
    setBurst((b) => b + 1)
    recording.current = false
  }

  if (finished) {
    const tier = tierOf(successes, total)
    const growth = outcome?.growth ?? null
    const evolved = growth !== null && formOf(c.forms.length, growth.expAfter) > formOf(c.forms.length, growth.expBefore)
    // 進化したときは、進化したあとのすがたを出す
    const resultEntry = growth ? formArt(c, formOf(c.forms.length, growth.expAfter)) : entry
    const resultFacing = growth ? companionFacing(c, resultEntry) : facing
    return (
      <main className="screen sp" style={sceneStyle}>
        <div className="sp__finale">
          <PowerUp art={resultEntry} level={tier} burst={burst} aura={successes} fullscreen facing={resultFacing} />
          <Feast key={burst} successes={successes} tier={tier} />
        </div>
        {growth && (
          <ExpBar
            name={c.name}
            fromExp={growth.expBefore}
            exp={growth.expAfter}
            showGain
            onLevelUp={() => sound.playSe('levelUp')}
            onDone={() => {
              if (evolved) later(() => sound.playSe('evolve'), PRACTICE_EVOLVE_GAP)
              setBarDone(true)
            }}
          />
        )}
        <p className="sp__result" role="status">{`${total}もじ中 ${successes}もじ せいこう！`}</p>
        <div className="pager">
          <button type="button" className="btn" onClick={restart}>{`もういちど ${LABELS.practice}`}</button>
          {outcome ? (
            <Link className="btn primary" to={`/stages/${stage.id}`}>ステージへ</Link>
          ) : (
            <button type="button" className="btn primary" disabled>きろくちゅう…</button>
          )}
        </div>
        {outcome?.clearedNow && (
          <div className="stage-clear" role="status">
            <p className="stage-clear__title">{`${LABELS.practice} クリア！`}</p>
            <p className="sp__clear-note">{`${LABELS.read}・${LABELS.write}に ちょうせん できるよ！`}</p>
          </div>
        )}
        {growth && evolved && barDone && <p className="levelup">{`${c.name}が しんかした！`}</p>}
      </main>
    )
  }

  const char = stage.chars[index]
  const kanji = data.kanji.find((k) => k.char === char)
  const example = data.examples.find((ex) => ex.char === char)
  const model = strokes?.[char]
  const isLast = index === total - 1

  const done = (r: { mistakes: number; assisted: boolean }) => {
    // 1字の結果は1回だけ
    if (current !== null) return
    const ok = r.mistakes === 0 && !r.assisted
    setCurrent(ok)
    setBurst((b) => b + 1)
    sound.playSe('powerUp')
  }

  const next = () => {
    const all = [...results, current === true]
    setResults(all)
    setCurrent(null)
    if (!isLast) {
      setIndex(index + 1)
      return
    }
    if (recording.current) return
    recording.current = true
    const s = all.filter(Boolean).length
    sound.playSe(`practiceResult${tierOf(s, total)}` as 'practiceResult1')
    setBurst((b) => b + 1)
    setFinished(true)
    void record(c.id, s)
  }

  /** 記録する前の さいこう で「2回目以降」を決める（はじめてクリアした回は満額） */
  const record = async (companionId: string, s: number) => {
    const runId = run.current
    let wasCleared = false
    try {
      wasCleared = practiceCleared((await store.getStageProgress([stage.id])).get(stage.id)?.bestPractice ?? 0, total)
    } catch (e) {
      console.warn('failed to read the stage progress', e)
    }
    try {
      await store.recordPractice(stage.id, s)
    } catch (e) {
      console.warn('failed to record practice', e)
    }
    const clearedNow = !wasCleared && practiceCleared(s, total)
    const full = practiceExp(stage.grade, s)
    const amount = wasCleared && full > 0 ? repeatExp(full) : full
    let growth: { expBefore: number; expAfter: number } | null = null
    if (amount > 0) {
      try {
        growth = await store.addExp(companionId, amount)
      } catch (e) {
        console.warn('failed to add exp', e)
      }
    }
    // 「もういちど」で次の回が始まっていたら、前の回の結果は出さない
    if (runId !== run.current) return
    setOutcome({ clearedNow, growth })
    if (clearedNow) later(() => sound.playSe('stageClear'), PRACTICE_CLEAR_SE_AT)
    // レベルアップの音は バー、進化の音は バーが のびきったあと
  }

  return (
    <main className="screen sp" style={sceneStyle}>
      {back}
      <Training
        art={entry}
        facing={facing}
        doneIndex={current === null ? null : index}
        success={current}
        gain={practiceKanjiExp(stage.grade, current === true)}
        aura={successes + (current ? 1 : 0)}
      />
      <div className="sp__head">
        <span>{`${index + 1} / ${total} もじめ`}</span>
        <span>{`せいこう ${successes + (current ? 1 : 0)}`}</span>
      </div>
      <div className="sp__kanji">
        <p className="sp__char" aria-label={`かんじ ${char}`}>{char}</p>
        <div className="sp__info">
          <p className="sp__reading">
            {kanji ? [...kanji.readings, ...(kanji.extraReadings ?? [])].map(displayReading).join('・') : ''}
          </p>
          {example && <SentenceView parts={toDisplayParts(example, 'read', stage.grade, gradeMap)} />}
        </div>
      </div>
      {model ? (
        <Pad key={index} model={model} onDone={done} />
      ) : (
        <p className="notice">かきかたの てほんが ないよ</p>
      )}
      {current !== null && (
        <p className={current ? 'sp__say ok' : 'sp__say ng'} role="status">
          {current ? 'せいこう！ げんき もりもり！' : 'おしい！ つぎは できるよ'}
        </p>
      )}
      {(current !== null || !model) && (
        <button type="button" className="btn primary sp__next" onClick={next}>
          {isLast ? 'けっかへ' : 'つぎへ'}
        </button>
      )}
    </main>
  )
}
