import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { monsterArt, type ArtEntry } from '../../core/art'
import { battleOutcome, levelOf, stageOf } from '../../core/monster'
import type { SessionState } from '../../core/testSession'
import { scoreOf } from '../../core/testSession'
import { useApp } from '../AppContext'
import { MonsterImage } from '../MonsterImage'
import { useMonster } from '../useMonster'
import { useBgm } from '../useSound'
import type { Growth } from '../useTestRunner'
import '../battle.css'

interface Props {
  state: SessionState
  saveFailed?: boolean
  enemy: ArtEntry
  growth: Growth | null
}

export default function TestResult({ state, saveFailed = false, enemy, growth }: Props) {
  const { art, sound } = useApp()
  const { profile } = useMonster()
  const { score, max } = scoreOf(state)
  const outcome = battleOutcome(state.answers.filter((a) => a.correct).length)
  const leveledUp = growth !== null && levelOf(growth.after) > levelOf(growth.before)
  const evolved = growth !== null && stageOf(growth.after) > stageOf(growth.before)
  useBgm(outcome === 'win' ? 'win' : null)
  const played = useRef({ defeat: false, levelUp: false, evolve: false })
  useEffect(() => {
    const p = played.current
    if (outcome === 'win' && !p.defeat) {
      p.defeat = true
      sound.playSe('defeat')
    }
    if (leveledUp && !p.levelUp) {
      p.levelUp = true
      sound.playSe('levelUp')
    }
    if (evolved && !p.evolve) {
      p.evolve = true
      sound.playSe('evolve')
    }
  }, [outcome, leveledUp, evolved, sound])
  const playerArt = profile ? monsterArt(art, profile.species, growth?.before ?? profile.maxLearned) : null

  return (
    <main className="screen">
      <h1>けっか</h1>
      <div className={`ending ending--${outcome}`}>
        <div className="ending__player">{playerArt && <MonsterImage art={playerArt} facing="right" />}</div>
        <div className="ending__enemy">
          <MonsterImage art={enemy} facing="right" />
        </div>
        <p className="ending__text">{outcome === 'win' ? 'たおした！' : 'にげられた…'}</p>
      </div>
      <p className="score">{score}てん / {max}てん</p>
      {saveFailed && <p className="notice">きろくを のこせなかったよ</p>}
      {leveledUp && (
        <p className="levelup" role="status">
          {`レベルアップ！ Lv.${levelOf(growth.before)} → Lv.${levelOf(growth.after)}`}
        </p>
      )}
      {evolved && profile && (
        <div className="evolve" role="status">
          <div className="evolve__art">
            <span className="evolve__old">
              <MonsterImage art={monsterArt(art, profile.species, growth.before)} facing="right" />
            </span>
            <span className="evolve__new">
              <MonsterImage art={monsterArt(art, profile.species, growth.after)} facing="right" />
            </span>
          </div>
          <p className="evolve__text">{`${monsterArt(art, profile.species, growth.after).name}に しんかした！`}</p>
        </div>
      )}
      <ol className="result-list">
        {state.answers.map((a) => (
          <li key={a.questionId} className={a.correct ? 'ok' : 'ng'}>
            <span className="mark">{a.correct ? '〇' : '✕'}</span> {a.char}
          </li>
        ))}
      </ol>
      <nav className="menu">
        <Link className="btn" to="/test">もういちど</Link>
        <Link className="btn" to="/">ホームへ</Link>
      </nav>
    </main>
  )
}
