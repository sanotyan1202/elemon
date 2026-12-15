// service worker（vite-plugin-pwa / workbox）の 絵の あつかい。art-manifest.json（生の JSON）から きめる。
// はじめの ダウンロード（プリキャッシュ）に 入れるのは: 最初の子（ぜんぶの 段階）・かわりの敵・タイトル・1年の 背景。
// ほかの 絵は globIgnores で はずし、つかう ときに 読んで ART_CACHE に ためる（src/core/artCache.ts が 先に 読む）

import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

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

/** 中身の ハッシュ（みじかい）。絵を おなじ なまえで さしかえると かわる */
export const contentHash = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 10)

/** manifest に ある 絵ごとの ハッシュ（キーは manifest の file。art/ は つけない）。artDir は public/art */
export function artVersions(manifest, artDir) {
  const versions = {}
  for (const f of allArt(manifest)) {
    const file = f.slice(ART_DIR.length)
    versions[file] = contentHash(readFileSync(join(artDir, file)))
  }
  return versions
}

/** versions を つけた manifest（src/core/art.ts が src に ?v=<hash> を つける） */
export const versionedManifest = (manifest, artDir) => ({ ...manifest, versions: artVersions(manifest, artDir) })

/**
 * vite の プラグイン: 配る art-manifest.json（dist と dev サーバー）に 絵の ハッシュ（versions）を 入れる。
 * 絵の URL が 中身で かわるので、さしかえた 絵は キャッシュに のこらない
 */
export function artVersionsPlugin({ publicDir = 'public' } = {}) {
  const artDir = join(publicDir, 'art')
  const read = () => JSON.parse(readFileSync(join(artDir, 'art-manifest.json'), 'utf8'))
  let outDir = 'dist'
  return {
    name: 'elemon-art-versions',
    configResolved(config) {
      outDir = config.build.outDir
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url || !/\/art\/art-manifest\.json(\?|$)/.test(req.url)) return next()
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(versionedManifest(read(), artDir)))
      })
    },
    // public/ の コピーの あと、service worker（closeBundle）を つくる まえに かきかえる
    writeBundle: {
      order: 'post',
      handler() {
        writeFileSync(join(outDir, 'art', 'art-manifest.json'), JSON.stringify(versionedManifest(read(), artDir)) + '\n')
      },
    },
  }
}

/** workbox の 設定の うち 絵の ぶん（globIgnores と runtimeCaching、?v= を むしする プリキャッシュ） */
export function pwaArtConfig(manifest) {
  return {
    // プリキャッシュの 絵は ?v=<hash> なしで 入る（中身が かわれば revision が かわる）。アプリは ?v つきで よむ
    ignoreURLParametersMatching: [/^utm_/, /^fbclid$/, /^v$/],
    globIgnores: lazyArt(manifest),
    runtimeCaching: [
      {
        // ?v=<hash> つき（中身が かわれば べつの URL = べつの キャッシュ）
        urlPattern: /\/art\/[^?]+\.(?:webp|png|jpe?g|svg)(?:\?.*)?$/,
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
