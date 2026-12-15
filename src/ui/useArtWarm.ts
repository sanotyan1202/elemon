import { useEffect, useState, type RefObject } from 'react'
import { creatureArtUrls } from '../core/artCache'
import { useApp } from './AppContext'

/** urls を うしろで 先に 読んでおく（画面は またない） */
export function useWarmArt(urls: string[], enabled = true): void {
  const { warmArt } = useApp()
  const key = urls.join('\n')
  useEffect(() => {
    if (enabled && warmArt && key) void warmArt(key.split('\n'))
  }, [warmArt, key, enabled])
}

/** ref の 場所が 画面に 見えたら urls を 先に 読む（見えるまでは 読まない） */
export function useWarmArtOnVisible(ref: RefObject<Element | null>, urls: string[]): void {
  const { warmArt } = useApp()
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!warmArt || visible || !el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true)
          io.disconnect()
        }
      },
      // すこし 手前から
      { rootMargin: '50% 0px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [ref, warmArt, visible])
  useWarmArt(urls, visible)
}

/** なかまにした子（連れていける子）の 絵を うしろで 読んでおく。ログインして モンスターが いる あいだ 1回 */
export function WarmOwnedArt() {
  const { store, art, warmArt } = useApp()
  useEffect(() => {
    if (!warmArt) return
    let cancelled = false
    store.allCreatures().then(
      (records) => {
        if (!cancelled) void warmArt(creatureArtUrls(art, records.map((r) => r.id)))
      },
      () => {},
    )
    return () => {
      cancelled = true
    }
  }, [store, art, warmArt])
  return null
}
