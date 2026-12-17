import type { ArtEntry } from '../core/art'
import { enemyHp, shownHp } from '../core/monster'
import { useKanjiText } from './KanjiText'
import { MonsterImage } from './MonsterImage'
import './battle.css'

export type BattleEvent = { kind: 'attack' | 'hurt'; seq: number } | null

interface Props {
  player: ArtEntry
  /** 連れていった子が敵・ボスなら 'left'（絵を反転して右を向かせる） */
  playerFacing?: 'right' | 'left'
  level: number
  /** こちらの のこりHP と さいだいHP（見せる数字） */
  playerHp: number
  playerMaxHp: number
  /** まちがえて うけた ダメージ（hurt のときに 数字で 出す） */
  damage?: number
  /** 回復した 回数。ふえるたびに 回復の 演出（0 なら 出さない） */
  healSeq?: number
  /** 回復した HP（演出で 数字で 出す） */
  heal?: number
  enemy: ArtEntry
  enemyLevel: number
  /** 敵の たいりょく（見せる さいだいHP）。あれば HP の 数字を 出す */
  enemyMaxHp?: number
  /** これまでの正解数 */
  correct: number
  /** 敵をたおすのに要る正解数（ステージのテスト・ボスは問題数） */
  hits: number
  event: BattleEvent
  /** ボス戦（敵を大きく出す） */
  boss?: boolean
  /** 戦いの 背景の絵（art/…）。なければ ふつうの 色 */
  background?: string | null
  /** レアモンスター: 敵の うしろが きらきら ひかる */
  rare?: boolean
  /** レアモンスター あらわる！（画面が ひかって、ことばが 出る） */
  rareIntro?: boolean
}

const SPARKLES = [0, 1, 2, 3, 4, 5]

export function BattleArena({
  player,
  playerFacing = 'right',
  level,
  playerHp,
  playerMaxHp,
  damage = 0,
  healSeq = 0,
  heal = 0,
  enemy,
  enemyLevel,
  enemyMaxHp,
  correct,
  hits,
  event,
  boss = false,
  background = null,
  rare = false,
  rareIntro = false,
}: Props) {
  const t = useKanjiText()
  const hp = enemyHp(correct, hits)
  const myHp = playerMaxHp > 0 ? Math.max(0, Math.min(1, playerHp / playerMaxHp)) : 0
  const attack = event?.kind === 'attack'
  const hurt = event?.kind === 'hurt'
  const playerClass = [
    'battle__player',
    attack ? 'battle--attack' : '',
    hurt ? 'battle--stagger' : '',
    myHp <= 0 && !hurt ? 'battle--weak' : '',
  ]
    .filter(Boolean)
    .join(' ')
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
  const myHpClass = myHp <= 0.25 ? 'battle__hp battle__hp--player battle__hp--low' : 'battle__hp battle__hp--player'

  return (
    <div
      className={`battle${boss ? ' battle--boss' : ''}${background ? ' battle--scene' : ''}${rare ? ' battle--rare' : ''}`}
      style={background ? { backgroundImage: `url(${background})` } : undefined}
    >
      <div className="battle__side battle__side--player">
        <div className="battle__label">
          <span className="battle__nameline">
            <span className="battle__name">{player.name}</span>
            <span className="battle__level">Lv.{level}</span>
          </span>
          <span className="battle__hprow">
            <span
              className={myHpClass}
              role="meter"
              aria-label="じぶんの たいりょく"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(myHp * 100)}
            >
              <i style={{ width: `${myHp * 100}%` }} />
            </span>
            <span className="battle__hpnum">{`${Math.max(0, playerHp)}/${playerMaxHp}`}</span>
          </span>
        </div>
        <div key={`p-${seqKey}`} className={playerClass}>
          <MonsterImage art={player} facing={playerFacing} />
        </div>
        {/* 回復: みどりの ひかりと ＋の数字（回復の たびに key が かわり、はじめから） */}
        {healSeq > 0 && (
          <span key={`h-${healSeq}`} className="battle__heal" aria-hidden="true">
            <span className="battle__heal-glow" aria-hidden="true" />
            {SPARKLES.slice(0, 4).map((i) => (
              <i key={i} aria-hidden="true" style={{ left: `${18 + i * 20}%`, animationDelay: `${i * 0.12}s` }} />
            ))}
            {heal > 0 && <b className="battle__heal-num" aria-hidden="true">{`+${heal}`}</b>}
          </span>
        )}
      </div>
      <div className="battle__side battle__side--enemy">
        <div className="battle__label battle__label--enemy">
          <span className="battle__nameline">
            <span className="battle__name">{enemy.name}</span>
            <span className="battle__level">Lv.{enemyLevel}</span>
          </span>
          <span className="battle__hprow">
            {enemyMaxHp !== undefined && (
              <span className="battle__hpnum">{`${shownHp(enemyMaxHp, correct, hits)}/${enemyMaxHp}`}</span>
            )}
            <span
              className="battle__hp"
              role="meter"
              aria-label="てきの たいりょく"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(hp * 100)}
            >
              <i style={{ width: `${hp * 100}%` }} />
            </span>
          </span>
        </div>
        <div key={`e-${seqKey}`} className={enemyClass}>
          {rare && <span className="battle__rare-glow" aria-hidden="true" />}
          <MonsterImage art={enemy} facing="right" />
          {rare && (
            <span className="battle__rare-sparkles" aria-hidden="true">
              {SPARKLES.map((i) => (
                <i key={i} style={{ left: `${8 + ((i * 37) % 84)}%`, top: `${6 + ((i * 53) % 70)}%`, animationDelay: `${i * 0.35}s` }} />
              ))}
            </span>
          )}
        </div>
      </div>
      {rareIntro && (
        <div className="battle__rare-intro">
          <span className="battle__rare-flash" aria-hidden="true" />
          <p className="battle__rare-banner" role="status">
            {t('レアモンスター {現|あらわ}る！')}
          </p>
        </div>
      )}
      {attack && <span key={`s-${seqKey}`} className="battle__slash" aria-hidden="true" />}
      {hurt && <span key={`f-${seqKey}`} className="battle__flash" aria-hidden="true" />}
      {hurt && damage > 0 && (
        <span key={`d-${seqKey}`} className="battle__damage">
          {`-${damage}`}
        </span>
      )}
    </div>
  )
}
