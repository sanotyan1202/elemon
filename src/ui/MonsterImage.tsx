import { useState } from 'react'
import type { ArtEntry } from '../core/art'

export const FALLBACK_SRC = 'art/fallback-enemy.svg'

interface Props {
  art: ArtEntry
  /** 絵そのものの向きは描くときに決める。反転が要るときだけ 'left' を使う */
  facing: 'right' | 'left'
  className?: string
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
