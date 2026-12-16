import { useState } from 'react'
import type { ArtEntry } from '../core/art'

export const FALLBACK_SRC = 'art/fallback-enemy.svg'

interface Props {
  art: ArtEntry
  /** 絵そのものの向きは描くときに決める。反転が要るときだけ 'left' を使う */
  facing: 'right' | 'left'
  className?: string
}

/**
 * いろの ついた 影（ずかんで まだ 会っていない いろちがい）。絵の かたちで くりぬいた（mask）いろの 板。
 * img は 大きさと alt の ため（見えない）。tint が なければ CSS の きまった いろ
 */
export function TintedSilhouette({ art, tint }: { art: ArtEntry; tint?: string }) {
  const url = `url("${art.src}")`
  return (
    <span className="tint-silhouette">
      <MonsterImage art={art} facing="right" className="tint-silhouette__shape" />
      <span
        className="tint-silhouette__fill"
        aria-hidden="true"
        style={{ maskImage: url, WebkitMaskImage: url, ...(tint ? { backgroundColor: tint } : {}) }}
      />
    </span>
  )
}

export function MonsterImage({ art, facing, className }: Props) {
  // 読み込みに失敗した src を覚えておき、そのときだけ代わりの絵にする（無限ループしない）
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const src = failedSrc === art.src ? FALLBACK_SRC : art.src
  const classes = ['monster-image', facing === 'left' ? 'flip' : '', className ?? ''].filter(Boolean).join(' ')
  return (
    <img
      src={src}
      alt={art.name}
      className={classes}
      draggable={false}
      onError={() => {
        if (src !== FALLBACK_SRC) setFailedSrc(art.src)
      }}
    />
  )
}
