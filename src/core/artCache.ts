import { areaOf, bossOf, enemiesOf, rareEnemyFor, variantsOf, type ArtManifest, type Creature } from './art'
import type { Species } from './monster'
import type { Grade } from './types'

/**
 * 絵の あとよみ。はじめの ダウンロード（プリキャッシュ）には 最初の子・1年の背景・タイトルだけを 入れ、
 * ほかの 絵（敵・ボス・いろちがい・レア・2年いこうの 背景）は つかう まえに 読んで service worker の
 * キャッシュ（ART_CACHE、vite.config.ts の runtimeCaching）に ためる。
 */

/** service worker の 絵の キャッシュ名（scripts/lib/pwa-art.mjs と おなじ） */
export const ART_CACHE = 'elemon-art'

/** バトルを はじめる まえに 敵の絵を まつ 上限（ms）。こえたら そのまま はじめる（読めなければ かわりの絵） */
export const BATTLE_ART_WAIT_MS = 1500

const uniq = (xs: (string | null | undefined)[]): string[] => [...new Set(xs.filter((x): x is string => !!x))]

/** その子の 絵（ぜんぶの 段階） */
export function creatureArtUrls(m: ArtManifest, ids: Iterable<string>): string[] {
  return uniq([...ids].flatMap((id) => m.byId.get(id)?.forms ?? []))
}

/**
 * その学年の ワールドで 出る 絵: ふつうの敵・ボス・いろちがい（ぜんぶの 段階）、その子（starter）の レア、
 * マップと バトルの 背景
 */
export function gradeArtUrls(m: ArtManifest, grade: Grade, starter: Species | null): string[] {
  const boss = bossOf(m, grade)
  const rare = starter ? rareEnemyFor(m, starter, grade) : null
  const creatures: Creature[] = [...enemiesOf(m, grade), ...(boss ? [boss, ...variantsOf(m, boss.id)] : []), ...(rare ? [rare] : [])]
  const area = areaOf(m, grade)
  return uniq([...creatures.flatMap((c) => c.forms), area?.mapBg, area?.battleBg])
}

/** バトルの はじめに 見える 絵: 出うる 敵（最初の 段階）と バトルの 背景 */
export function battleArtUrls(m: ArtManifest, grade: Grade, enemies: (Creature | null)[]): string[] {
  return uniq([...enemies.map((c) => c?.forms[0]), areaOf(m, grade)?.battleBg])
}

export type ArtFetcher = (url: string) => Promise<void>

export interface ArtWarmer {
  /** urls を 読んで キャッシュに ためる（読めた／読めなかった あとに おわる。失敗は なげない）。first なら 先に */
  warm(urls: string[], opts?: { first?: boolean }): Promise<void>
}

/** 同時に concurrency こずつ 読む。読めた url は 2回 読まない（失敗したら つぎに また ためす） */
export function createArtWarmer(fetcher: ArtFetcher, concurrency = 4): ArtWarmer {
  const started = new Map<string, Promise<void>>()
  const queue: { url: string; run: () => void }[] = []
  let active = 0

  const pump = () => {
    while (active < concurrency && queue.length > 0) {
      active++
      queue.shift()!.run()
    }
  }

  const load = (url: string, first: boolean): Promise<void> => {
    const known = started.get(url)
    if (known) {
      if (first) {
        // まだ ならんでいたら 先頭へ
        const i = queue.findIndex((q) => q.url === url)
        if (i > 0) queue.unshift(...queue.splice(i, 1))
      }
      return known
    }
    const p = new Promise<void>((resolve) => {
      const run = () => {
        fetcher(url)
          .catch(() => {
            started.delete(url)
          })
          .finally(() => {
            active--
            resolve()
            pump()
          })
      }
      if (first) queue.unshift({ url, run })
      else queue.push({ url, run })
    })
    started.set(url, p)
    return p
  }

  return {
    warm(urls, opts) {
      const first = !!opts?.first
      // first は 並べた 順の まま 先頭に 来るよう、うしろから 入れる
      const list = first ? [...urls].reverse() : urls
      const all = list.map((u) => load(u, first))
      pump()
      return Promise.all(all).then(() => undefined)
    },
  }
}

/** p を まつ。ms を こえたら またずに おわる */
export function waitAtMost(p: Promise<unknown>, ms: number): Promise<void> {
  return new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms)
    p.then(
      () => {
        clearTimeout(t)
        resolve()
      },
      () => {
        clearTimeout(t)
        resolve()
      },
    )
  })
}

/**
 * ブラウザの 読み方: service worker が いれば fetch だけで その キャッシュ（CacheFirst）に 入る。
 * まだ いなければ（はじめて ひらいた とき）Cache API に じかに 入れる
 */
export const browserArtFetcher: ArtFetcher = async (url) => {
  const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined
  if (sw && !sw.controller && typeof caches !== 'undefined') {
    const cache = await caches.open(ART_CACHE)
    const abs = new URL(url, document.baseURI).href
    if (!(await cache.match(abs))) await cache.add(abs)
    return
  }
  const res = await fetch(url)
  if (!res.ok) throw new Error(`art ${url}: ${res.status}`)
  await res.blob()
}
