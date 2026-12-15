// service worker（vite-plugin-pwa / workbox）の 絵の あつかい。art-manifest.json（生の JSON）から きめる。
// はじめの ダウンロード（プリキャッシュ）に 入れるのは: 最初の子（ぜんぶの 段階）・かわりの敵・タイトル・1年の 背景。
// ほかの 絵は globIgnores で はずし、つかう ときに 読んで ART_CACHE に ためる（src/core/artCache.ts が 先に 読む）

/** src/core/artCache.ts の ART_CACHE と おなじ */
export const ART_CACHE = 'elemon-art'
const ART_DIR = 'art/'

/** manifest に ある 絵 ぜんぶ（art/… の パス） */
export function allArt(manifest) {
  const files = [
    ...manifest.creatures.flatMap((c) => c.forms),
    manifest.fallbackEnemy.file,
    ...(manifest.titleBg ? [manifest.titleBg] : []),
    ...Object.values(manifest.areas ?? {}).flatMap((a) => [a.mapBg, a.battleBg]),
  ]
  return [...new Set(files.map((f) => ART_DIR + f))]
}

/** はじめの ダウンロードに 入れる 絵 */
export function precachedArt(manifest) {
  const first = manifest.areas?.['1']
  const files = [
    ...manifest.creatures.filter((c) => c.kind === 'starter').flatMap((c) => c.forms),
    manifest.fallbackEnemy.file,
    ...(manifest.titleBg ? [manifest.titleBg] : []),
    ...(first ? [first.mapBg, first.battleBg] : []),
  ]
  return [...new Set(files.map((f) => ART_DIR + f))]
}

/** つかう ときに 読む 絵 */
export function lazyArt(manifest) {
  const pre = new Set(precachedArt(manifest))
  return allArt(manifest).filter((f) => !pre.has(f))
}

/** workbox の 設定の うち 絵の ぶん（globIgnores と runtimeCaching） */
export function pwaArtConfig(manifest) {
  return {
    globIgnores: lazyArt(manifest),
    runtimeCaching: [
      {
        urlPattern: /\/art\/.+\.(?:webp|png|jpe?g|svg)$/,
        handler: 'CacheFirst',
        options: {
          cacheName: ART_CACHE,
          expiration: { maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 * 365 },
          cacheableResponse: { statuses: [200] },
        },
      },
    ],
  }
}
