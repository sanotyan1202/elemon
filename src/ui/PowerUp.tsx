import type { CSSProperties } from 'react'
import type { ArtEntry } from '../core/art'
import { MonsterImage } from './MonsterImage'
import './PowerUp.css'

export interface PowerUpProps {
  art: ArtEntry
  /** 0: ふだん（かすかなオーラ）、1: 小さな光、2: 中くらいの光、3: 画面いっぱいの光 */
  level: 0 | 1 | 2 | 3
  /** 変わるたびに演出を最初からやりなおす */
  burst?: number
  /** これまでの せいこう の数。多いほどオーラが大きい */
  aura?: number
  /** level 3 のとき、画面いっぱいに光らせる */
  fullscreen?: boolean
  /** 絵の向き。反転が要るときだけ 'left'（既定は right） */
  facing?: 'right' | 'left'
  /** うしろの 背景の 絵（URL）。あれば inline で background-image に する */
  bg?: string
}

const SPARKLES = [0, 1, 2, 3, 4, 5]

/** モンスターのまわりの、パワーアップのかざり（CSS だけ）。 */
export function PowerUp({ art, level, burst = 0, aura = 0, fullscreen = false, facing = 'right', bg }: PowerUpProps) {
  const style = { '--aura': 1 + Math.min(aura, 10) * 0.06, ...(bg ? { backgroundImage: `url(${bg})` } : {}) } as CSSProperties
  return (
    <div className={`powerup powerup--l${level}`} style={style} data-level={level}>
      <span className="powerup__glow" />
      {level > 0 && (
        <span key={burst} className="powerup__fx" aria-hidden="true">
          <span className="powerup__ring" />
          {level >= 2 && <span className="powerup__ring powerup__ring--late" />}
          {SPARKLES.slice(0, level === 1 ? 2 : 6).map((i) => (
            <span key={i} className="powerup__spark" style={{ '--a': `${i * 60 + 20}deg` } as CSSProperties} />
          ))}
        </span>
      )}
      <MonsterImage art={art} facing={facing} />
      {level === 3 && fullscreen && <span key={`f${burst}`} className="powerup__flash" aria-hidden="true" />}
    </div>
  )
}
