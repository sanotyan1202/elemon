import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { evolveNoteOf, type ArtEntry } from '../../core/art'
import { formOf, levelOfExp } from '../../core/growth'
import { battleOutcome } from '../../core/monster'
import type { SessionState } from '../../core/testSession'
import { useApp } from '../AppContext'
import { FriendScene } from '../FriendScene'
import { ExpBar } from '../ExpBar'
import { useKanjiText } from '../KanjiText'
import { MonsterImage } from '../MonsterImage'
import { useBgm } from '../useSound'
import type { TestReport } from '../useTestRunner'
import { companionArt, companionFacing, type Companion } from './CompanionSelect'
import '../battle.css'

export type { TestReport }

/** 「せいかい ○もん / ○もん」（きろくも 同じ） */
export const tallyText = (correct: number, total: number) => `{正解|せいかい} ${correct}{問|もん} / ${total}{問|もん}`

/** 進化の ことば。なまえが かわれば「○○は △△に 進化した！」、かわらなければ「○○が 進化した！」 */
export const evolveText = (before: string, after: string) =>
  before === after ? `${before}が {進化|しんか}した！` : `${before}は ${after}に {進化|しんか}した！`

/** たおした音のあと、ステージクリア → レベルアップ → 進化 → なかまに なる場面 の順（ms） */
const CLEAR_SE_AT = 800
/** バーが のびはじめるまで（ステージクリアの音が 先に鳴る） */
const BAR_DELAY = 700
/** バーが のびきってから 進化の音まで */
const EVOLVE_SE_GAP = 200
/** なかまに なる場面を始める時間。たおした演出（1.5秒）と、バー（最長3秒）・進化（のびきってから 3秒ほど）が終わってから */
const friendDelay = (clearedNow: boolean, leveledUp: boolean, evolved: boolean) =>
  evolved ? 7500 : leveledUp ? 3600 : clearedNow ? 2000 : 1600

interface Props {
  state: SessionState
  /** せいかいの数 / 問題の数（「せいかい ○もん / ○もん」） */
  tally: { correct: number; total: number }
  saveFailed?: boolean
  /** 連れていった子（テストを始めたときの経験値） */
  companion: Companion
  enemy: ArtEntry
  /** 敵をたおすのに要る正解数 */
  hits: number
  /** 経験値・クリア・捕まえた結果（記録中は null） */
  report: TestReport | null
  /** 「もういちど」。なければ出さない */
  onRetry?: () => void
  /** 戻り先。なければ ホーム */
  back?: { to: string; label: string }
  /** ボス戦（敵を大きく出す） */
  boss?: boolean
  /** 戦いの 背景の絵（art/…）。なければ ふつうの 色 */
  background?: string | null
  /** レアモンスターだった（なかまに なったときの ことばが かわる） */
  rare?: boolean
}

export default function TestResult({ state, tally, saveFailed = false, companion, enemy, hits, report, onRetry, back, boss = false, background = null, rare = false }: Props) {
  const { sound } = useApp()
  const t = useKanjiText()
  // こちらが たおれたら（やられた…）クリアにも なかまにも ならない
  const outcome = state.knockedOut ? 'ko' : battleOutcome(state.answers.filter((a) => a.correct).length, hits)
  const growth = report?.growth ?? null
  const clearedNow = report?.clearedNow ?? false
  const leveledUp = growth !== null && levelOfExp(growth.expAfter) > levelOfExp(growth.expBefore)
  // しんかは その子の しんかレベル（evolveAt）を こえたとき
  const evolved = growth !== null && formOf(companion.creature, growth.expAfter) > formOf(companion.creature, growth.expBefore)
  // しんかした すがたで なにが かわったか（なければ 出さない）
  const evolveNote = evolved && growth ? evolveNoteOf(companion.creature, formOf(companion.creature, growth.expAfter)) : null
  const caught = report?.catch ?? null
  // なかまに なったときだけ 場面を出す（ならなかったら ふつうの クリア）
  const friend = caught?.success && outcome !== 'ko' ? caught : null
  const [friendStarted, setFriendStarted] = useState(false)
  const [friendDone, setFriendDone] = useState(false)
  const [barDone, setBarDone] = useState(false)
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
    if (!hasReport || !clearedNow) return
    const timer = setTimeout(() => sound.playSe('stageClear'), CLEAR_SE_AT)
    return () => clearTimeout(timer)
    // report は null → 結果 と1回だけ届く。音は鳴らし直さない
  }, [hasReport, clearedNow, sound])

  // バーが のびきったら 進化（レベルアップの音は バーが レベルごとに鳴らす）
  useEffect(() => {
    if (!barDone || !evolved) return
    const timer = setTimeout(() => sound.playSe('evolve'), EVOLVE_SE_GAP)
    return () => clearTimeout(timer)
  }, [barDone, evolved, sound])

  const artOf = (exp: number) => companionArt(companion, exp)
  const facingOf = (exp: number) => companionFacing(companion.creature, artOf(exp))
  const startExp = growth ? growth.expBefore : companion.exp

  return (
    <main className="screen">
      <h1>{t('{結果|けっか}')}</h1>
      <div
        className={`ending ending--${outcome}${boss ? ' ending--boss' : ''}${friendStarted ? ' ending--friend' : ''}${background ? ' battle--scene' : ''}`}
        style={background ? { backgroundImage: `url(${background})` } : undefined}
      >
        <div className="ending__player">
          <MonsterImage art={artOf(startExp)} facing={facingOf(startExp)} />
        </div>
        <div className="ending__enemy">
          <MonsterImage art={enemy} facing="right" />
        </div>
        <p className="ending__text">
          {outcome === 'ko' ? 'やられた…' : outcome === 'win' ? (caught && !caught.success ? 'クリア！' : 'たおした！') : 'にげられた…'}
        </p>
        {/* なかまに なる場面は、この上の場面の中で（スクロールしなくても見える） */}
        {friend && (
          <FriendScene
            enemy={enemy}
            result={friend}
            rare={rare}
            delay={friendDelay(clearedNow, leveledUp, evolved)}
            onStart={() => setFriendStarted(true)}
            onDone={() => setFriendDone(true)}
          />
        )}
      </div>
      {friend && friendDone && (
        <>
          {friend.variant && <p className="friend-note">{friend.variant.name}</p>}
          {friend.first && <p className="friend-note">{t('ずかんに {登録|とうろく}！')}</p>}
          {!friend.first && friend.bonus > 0 && <p className="friend-note">{t(`ボーナス ＋${friend.bonus} {経験値|けいけんち}`)}</p>}
        </>
      )}
      {/* けいけんちは 目が行く 場面の すぐ下に（バーが のびる） */}
      {growth && (
        <ExpBar
          name={artOf(growth.expBefore).name}
          fromExp={growth.expBefore}
          exp={growth.expAfter}
          showGain
          delayMs={BAR_DELAY}
          onLevelUp={() => sound.playSe('levelUp')}
          onDone={() => setBarDone(true)}
        />
      )}
      <p className="score score--compact">{t(tallyText(tally.correct, tally.total))}</p>
      {saveFailed && <p className="notice">{t('{記録|きろく}を {残|のこ}せなかったよ')}</p>}
      {/* 進化や捕まえる演出が高いので、ボタンは その前に置く（360x640 でスクロールなしに見える） */}
      <nav className="menu result-actions">
        {onRetry && <button type="button" className="btn" onClick={onRetry}>{t('もう{一度|いちど}')}</button>}
        <Link className="btn" to={back?.to ?? '/'}>{t(back?.label ?? 'ホームへ')}</Link>
      </nav>
      {clearedNow && outcome !== 'ko' && (
        <div className="stage-clear" role="status">
          <p className="stage-clear__title">{report?.kind === 'boss' ? 'ボス クリア！' : 'ステージクリア！'}</p>
        </div>
      )}
      {growth && evolved && barDone && (
        <div className="evolve" role="status">
          <div className="evolve__art">
            <span className="evolve__old">
              <MonsterImage art={artOf(growth.expBefore)} facing={facingOf(growth.expBefore)} />
            </span>
            <span className="evolve__new">
              <MonsterImage art={artOf(growth.expAfter)} facing={facingOf(growth.expAfter)} />
            </span>
          </div>
          <p className="evolve__text">{t(evolveText(artOf(growth.expBefore).name, artOf(growth.expAfter).name))}</p>
          {/* なにが かわったか（manifest の evolveNotes） */}
          {evolveNote && <p className="evolve__note">{t(`{進化|しんか}！ ${evolveNote}`)}</p>}
        </div>
      )}
      <ol className="result-list">
        {/* 同じ字が 2回 出ることが あるので key は 順番 */}
        {state.answers.map((a, i) => (
          <li key={i} className={a.correct ? 'ok' : 'ng'}>
            <span className="mark">{a.correct ? '〇' : '✕'}</span> {a.char}
          </li>
        ))}
      </ol>
    </main>
  )
}
