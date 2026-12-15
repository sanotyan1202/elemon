import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import type { Se } from '../../audio/sound'
import { creature, formArt, type ArtEntry } from '../../core/art'
import { formOf, levelOfExp } from '../../core/growth'
import { battleOutcome } from '../../core/monster'
import { scoreOf, type SessionState } from '../../core/testSession'
import { useApp } from '../AppContext'
import { ExpBar } from '../ExpBar'
import { MonsterImage } from '../MonsterImage'
import { useMonster } from '../useMonster'
import { useBgm } from '../useSound'
import type { StageReport } from '../useTestRunner'
import '../battle.css'

export type { StageReport }

/** たおした音のあと、ステージクリア → レベルアップ → 進化 の順に鳴らす（ms） */
const CLEAR_SE_AT = 800
const LEVEL_UP_SE_AT = 2000
const EVOLVE_SE_AT = 2800

interface Props {
  state: SessionState
  /** なければ scoreOf(state) */
  score?: { score: number; max: number }
  saveFailed?: boolean
  enemy: ArtEntry
  /** 敵をたおすのに要る正解数 */
  hits: number
  /** ステージのテストの結果（ステージのテストでまだ記録中なら null、がくねんテストなら undefined） */
  stage?: StageReport | null
  /** 「もういちど」。なければ がくねんテストの えらびへ */
  onRetry?: () => void
  /** 戻り先。なければ ホーム */
  back?: { to: string; label: string }
  /** ボス戦（敵を大きく出す） */
  boss?: boolean
}

const testName = (t: 'read' | 'write') => (t === 'read' ? 'よみテスト' : 'かきテスト')

export default function TestResult({ state, score: given, saveFailed = false, enemy, hits, stage, onRetry, back, boss = false }: Props) {
  const { art, sound } = useApp()
  const { profile } = useMonster()
  const { score, max } = given ?? scoreOf(state)
  const outcome = battleOutcome(state.answers.filter((a) => a.correct).length, hits)
  const growth = stage?.clearedNow ? stage : null
  const leveledUp = growth !== null && levelOfExp(growth.expAfter) > levelOfExp(growth.expBefore)
  const evolved = growth !== null && formOf('starter', growth.expAfter) > formOf('starter', growth.expBefore)
  useBgm(outcome === 'win' ? 'win' : null)

  const defeatPlayed = useRef(false)
  useEffect(() => {
    if (outcome === 'win' && !defeatPlayed.current) {
      defeatPlayed.current = true
      sound.playSe('defeat')
    }
  }, [outcome, sound])

  useEffect(() => {
    if (!growth) return
    const seq: [Se, number][] = [['stageClear', CLEAR_SE_AT]]
    if (leveledUp) seq.push(['levelUp', LEVEL_UP_SE_AT])
    if (evolved) seq.push(['evolve', EVOLVE_SE_AT])
    const timers = seq.map(([se, at]) => setTimeout(() => sound.playSe(se), at))
    return () => timers.forEach(clearTimeout)
    // growth は1回だけ変わる（null → 結果）
  }, [growth, leveledUp, evolved, sound])

  const artOf = (exp: number) => (profile ? formArt(creature(art, profile.species)!, formOf('starter', exp)) : null)
  // ステージ・ボスでは記録が終わる（stage が届く）まで出さない。exp が先に進んで進化後の姿が一瞬出るのを防ぐ
  const playerArt = profile && stage !== null ? artOf(stage ? stage.expBefore : profile.exp) : null

  return (
    <main className="screen">
      <h1>けっか</h1>
      <div className={`ending ending--${outcome}${boss ? ' ending--boss' : ''}`}>
        <div className="ending__player">{playerArt && <MonsterImage art={playerArt} facing="right" />}</div>
        <div className="ending__enemy">
          <MonsterImage art={enemy} facing="right" />
        </div>
        <p className="ending__text">{outcome === 'win' ? 'たおした！' : 'にげられた…'}</p>
      </div>
      <p className="score">{score}てん / {max}てん</p>
      {saveFailed && <p className="notice">きろくを のこせなかったよ</p>}
      {growth && (
        <div className="stage-clear" role="status">
          <p className="stage-clear__title">{growth.kind === 'boss' ? 'ボス クリア！' : 'ステージクリア！'}</p>
          <p className="stage-clear__exp">{`＋${growth.expAfter - growth.expBefore} けいけんち`}</p>
        </div>
      )}
      {stage && !stage.clearedNow && stage.missing && (
        <p className="stage-hint">{`つぎは ${testName(stage.missing)}で 100てんを とろう`}</p>
      )}
      {growth && leveledUp && (
        <p className="levelup" role="status">
          {`レベルアップ！ Lv.${levelOfExp(growth.expBefore)} → Lv.${levelOfExp(growth.expAfter)}`}
        </p>
      )}
      {/* 進化の絵が高いので、ボタンは その前に置く（360x640 でスクロールなしに見える） */}
      <nav className="menu">
        {onRetry ? (
          <button type="button" className="btn" onClick={onRetry}>もういちど</button>
        ) : (
          <Link className="btn" to="/test">もういちど</Link>
        )}
        <Link className="btn" to={back?.to ?? '/'}>{back?.label ?? 'ホームへ'}</Link>
      </nav>
      {growth && evolved && profile && (
        <div className="evolve" role="status">
          <div className="evolve__art">
            <span className="evolve__old">
              <MonsterImage art={artOf(growth.expBefore)!} facing="right" />
            </span>
            <span className="evolve__new">
              <MonsterImage art={artOf(growth.expAfter)!} facing="right" />
            </span>
          </div>
          <p className="evolve__text">{`${artOf(growth.expAfter)!.name}に しんかした！`}</p>
        </div>
      )}
      {growth && <ExpBar exp={growth.expAfter} />}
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
