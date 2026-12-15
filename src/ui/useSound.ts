import { useEffect } from 'react'
import type { Bgm } from '../audio/sound'
import { useApp } from './AppContext'

/** この画面が開いている間、その BGM を流す。undefined なら何もしない（子の画面にまかせる） */
export function useBgm(b: Bgm | null | undefined) {
  const { sound } = useApp()
  useEffect(() => {
    if (b === undefined) return
    sound.playBgm(b)
    return () => {
      // 次の画面の useBgm が同じ曲を頼めば、曲は止まらない
      sound.playBgm(null)
    }
  }, [sound, b])
}
