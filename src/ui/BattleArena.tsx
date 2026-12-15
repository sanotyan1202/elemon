import type { ArtEntry } from '../core/art'
import { enemyHp } from '../core/monster'
import { MonsterImage } from './MonsterImage'
import './battle.css'

export type BattleEvent = { kind: 'attack' | 'hurt'; seq: number } | null

interface Props {
  player: ArtEntry
  /** 連れていった子が敵・ボスなら 'left'（絵を反転して右を向かせる） */
  playerFacing?: 'right' | 'left'
  level: number
  enemy: ArtEntry
  /** これまでの正解数 */
  correct: number
  /** 敵をたおすのに要る正解数（がくねんテストは6、ステージのテストは問題数） */
  hits: number
  event: BattleEvent
  /** ボス戦（敵を大きく出す） */
  boss?: boolean
}

export function BattleArena({ player, playerFacing = 'right', level, enemy, correct, hits, event, boss = false }: Props) {
  const hp = enemyHp(correct, hits)
  const attack = event?.kind === 'attack'
  const hurt = event?.kind === 'hurt'
  const playerClass = ['battle__player', attack ? 'battle--attack' : '', hurt ? 'battle--stagger' : ''].filter(Boolean).join(' ')
  const enemyClass = [
    'battle__enemy',
    attack ? 'battle--hit' : '',
    hurt ? 'battle--lunge' : '',
    hp <= 0 && !attack ? 'battle--weak' : '',
  ]
    .filter(Boolean)
    .join(' ')
  // seq が変わるたびに key が変わり、アニメーションが最初からやり直しになる
  const seqKey = event ? `${event.kind}-${event.seq}` : 'idle'

  return (
    <div className={boss ? 'battle battle--boss' : 'battle'}>
      <div className="battle__side battle__side--player">
        <p className="battle__label">
          <span className="battle__name">{player.name}</span>
          <span className="battle__level">Lv.{level}</span>
        </p>
        <div key={`p-${seqKey}`} className={playerClass}>
          <MonsterImage art={player} facing={playerFacing} />
        </div>
      </div>
      <div className="battle__side battle__side--enemy">
        <div className="battle__label battle__label--enemy">
          <span className="battle__name">{enemy.name}</span>
          <div
            className="battle__hp"
            role="meter"
            aria-label="てきの たいりょく"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(hp * 100)}
          >
            <i style={{ width: `${hp * 100}%` }} />
          </div>
        </div>
        <div key={`e-${seqKey}`} className={enemyClass}>
          <MonsterImage art={enemy} facing="right" />
        </div>
      </div>
      {attack && <span key={`s-${seqKey}`} className="battle__slash" aria-hidden="true" />}
    </div>
  )
}
