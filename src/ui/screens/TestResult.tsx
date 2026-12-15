import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Se } from '../../audio/sound'
import type { ArtEntry } from '../../core/art'
import { formOf, levelOfExp } from '../../core/growth'
import { battleOutcome } from '../../core/monster'
import { scoreOf, type SessionState } from '../../core/testSession'
import { useApp } from '../AppContext'
import { CatchScene, catchSummary } from '../CatchScene'
import { ExpBar } from '../ExpBar'
import { MonsterImage } from '../MonsterImage'
import { useBgm } from '../useSound'
import type { TestReport } from '../useTestRunner'
import { companionArt, companionFacing, type Companion } from './CompanionSelect'
import '../battle.css'

export type { TestReport }

/** たおした音のあと、ステージクリア → レベルアップ → 進化 → 捕まえる演出 の順（ms） */
const CLEAR_SE_AT = 800
const LEVEL_UP_SE_AT = 2000
const EVOLVE_SE_AT = 2800
/** 捕まえる演出を始める時間。前の演出（進化は 5.5秒ほど）が終わってから */
const catchDelay = (clearedNow: boolean, leveledUp: boolean, evolved: boolean) =>
  evolved ? 6000 : leveledUp ? 3000 : clearedNow ? 2000 : 1200

interface Props {
  state: SessionState
  /** なければ scoreOf(state) */
  score?: { score: number; max: number }
  saveFailed?: boolean
  /** 連れていった子（テストを始めたときの経験値） */
  companion: Companion
  enemy: ArtEntry
  /** 敵をたおすのに要る正解数 */
  hits: number
  /** 経験値・クリア・捕まえた結果（記録中は null） */
  report: TestReport | null
  /** 「もういちど」。なければ がくねんテストの えらびへ */
  onRetry?: () => void
  /** 戻り先。なければ ホーム */
  back?: { to: string; label: string }
  /** ボス戦（敵を大きく出す） */
  boss?: boolean
}

const testName = (t: 'read' | 'write') => (t === 'read' ? 'よみテスト' : 'かきテスト')

export default function TestResult({ state, score: given, saveFailed = false, companion, enemy, hits, report, onRetry, back, boss = false }: Props) {
  const { sound } = useApp()
  const { score, max } = given ?? scoreOf(state)
  const outcome = battleOutcome(state.answers.filter((a) => a.correct).length, hits)
  const formCount = companion.creature.forms.length
  const growth = report?.growth ?? null
  const gained = growth ? growth.expAfter - growth.expBefore : 0
  const clearedNow = report?.clearedNow ?? false
  const leveledUp = growth !== null && levelOfExp(growth.expAfter) > levelOfExp(growth.expBefore)
  const evolved = growth !== null && formOf(formCount, growth.expAfter) > formOf(formCount, growth.expBefore)
  const caught = report?.catch ?? null
  const [catchDone, setCatchDone] = useState(false)
  useBgm(outcome === 'win' ? 'win' : null)

  const defeatPlayed = useRef(false)
  useEffect(() => {
    if (outcome === 'win' && !defeatPlayed.current) {
      defeatPlayed.current = true
      sound.playSe('defeat')
    }
  }, [outcome, sound])

  const hasReport = report !== null
  useEffect(() => {
    if (!hasReport) return
    const seq: [Se, number][] = []
    if (clearedNow) seq.push(['stageClear', CLEAR_SE_AT])
    if (leveledUp) seq.push(['levelUp', LEVEL_UP_SE_AT])
    if (evolved) seq.push(['evolve', EVOLVE_SE_AT])
    const timers = seq.map(([se, at]) => setTimeout(() => sound.playSe(se), at))
    return () => timers.forEach(clearTimeout)
    // report は null → 結果 と1回だけ届く。missing があとで足されても、音は鳴らし直さない
  }, [hasReport, clearedNow, leveledUp, evolved, sound])

  const artOf = (exp: number) => companionArt(companion, exp)
  const facingOf = (exp: number) => companionFacing(companion.creature, artOf(exp))
  const startExp = growth ? growth.expBefore : companion.exp

  return (
    <main className="screen">
      <h1>けっか</h1>
      <div className={`ending ending--${outcome}${boss ? ' ending--boss' : ''}`}>
        <div className="ending__player">
          <MonsterImage art={artOf(startExp)} facing={facingOf(startExp)} />
        </div>
        <div className="ending__enemy">
          <MonsterImage art={enemy} facing="right" />
        </div>
        <p className="ending__text">{outcome === 'win' ? 'たおした！' : 'にげられた…'}</p>
      </div>
      {/* 捕まえる演出は下のほうなので、結果を上にも1行で出す */}
      {caught && catchDone && (
        <p className="catch-summary" role="status">
          {catchSummary(enemy.name, caught)}
        </p>
      )}
      <p className="score">{score}てん / {max}てん</p>
      {saveFailed && <p className="notice">きろくを のこせなかったよ</p>}
      {/* 進化や捕まえる演出が高いので、ボタンは その前に置く（360x640 でスクロールなしに見える） */}
      <nav className="menu">
        {onRetry ? (
          <button type="button" className="btn" onClick={onRetry}>もういちど</button>
        ) : (
          <Link className="btn" to="/test">もういちど</Link>
        )}
        <Link className="btn" to={back?.to ?? '/'}>{back?.label ?? 'ホームへ'}</Link>
      </nav>
      {clearedNow && (
        <div className="stage-clear" role="status">
          <p className="stage-clear__title">{report?.kind === 'boss' ? 'ボス クリア！' : 'ステージクリア！'}</p>
        </div>
      )}
      {report?.missing && <p className="stage-hint">{`つぎは ${testName(report.missing)}で 100てんを とろう`}</p>}
      {growth && gained > 0 && <p className="exp-gain">{`＋${gained} けいけんち`}</p>}
      {growth && leveledUp && (
        <p className="levelup" role="status">
          {`レベルアップ！ Lv.${levelOfExp(growth.expBefore)} → Lv.${levelOfExp(growth.expAfter)}`}
        </p>
      )}
      {growth && evolved && (
        <div className="evolve" role="status">
          <div className="evolve__art">
            <span className="evolve__old">
              <MonsterImage art={artOf(growth.expBefore)} facing={facingOf(growth.expBefore)} />
            </span>
            <span className="evolve__new">
              <MonsterImage art={artOf(growth.expAfter)} facing={facingOf(growth.expAfter)} />
            </span>
          </div>
          <p className="evolve__text">{`${companion.creature.name}が しんかした！`}</p>
        </div>
      )}
      {growth && <ExpBar exp={growth.expAfter} formCount={formCount} />}
      {caught && (
        <CatchScene enemy={enemy} result={caught} delay={catchDelay(clearedNow, leveledUp, evolved)} onDone={() => setCatchDone(true)} />
      )}
      <ol className="result-list">
        {state.answers.map((a) => (
          <li key={a.questionId} className={a.correct ? 'ok' : 'ng'}>
            <span className="mark">{a.correct ? '〇' : '✕'}</span> {a.char}
          </li>
        ))}
      </ol>
    </main>
  )
}
