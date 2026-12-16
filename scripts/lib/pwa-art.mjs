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

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x))
const hex2 = (n) => Math.round(clamp(n, 0, 255)).toString(16).padStart(2, '0')

/** RGB（0-255）→ HSL（h: 0-360, s・l: 0-1） */
function rgbToHsl(r, g, b) {
  r /= 255
  g /= 255
  b /= 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  if (d === 0) return [0, 0, l]
  const s = d / (1 - Math.abs(2 * l - 1))
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, s, l]
}

function hslToHex(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = l - c / 2
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x]
  return '#' + [r, g, b].map((v) => hex2((v + m) * 255)).join('')
}

const HUE_BINS = 24

/**
 * 絵の いちばん 目だつ いろ（すけていない・あざやかな ピクセルの 色相で いちばん 多い もの）を '#rrggbb' で。
 * ずかんの うすい はいいろの 上で 見えるように あかるさと あざやかさを ととのえる。
 * あざやかな ピクセルが なければ null（アプリは きまった いろを つかう）
 */
export async function dominantTint(input) {
  const { default: sharp } = await import('sharp')
  const { data, info } = await sharp(input)
    .resize(48, 48, { fit: 'inside' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const bins = Array.from({ length: HUE_BINS }, () => ({ w: 0, r: 0, g: 0, b: 0 }))
  for (let i = 0; i < data.length; i += info.channels) {
    const [r, g, b, a] = [data[i], data[i + 1], data[i + 2], data[i + 3]]
    if (a < 200) continue
    const [h, s, l] = rgbToHsl(r, g, b)
    if (s < 0.35 || l < 0.15 || l > 0.9) continue
    const w = s * (1 - Math.abs(2 * l - 1))
    const bin = bins[Math.floor(h / (360 / HUE_BINS)) % HUE_BINS]
    bin.w += w
    bin.r += r * w
    bin.g += g * w
    bin.b += b * w
  }
  // となりの 色相も あわせて いちばん おおい ところ
  let best = -1
  let bestW = 0
  for (let i = 0; i < HUE_BINS; i++) {
    const w = [-1, 0, 1].reduce((t, k) => t + bins[(i + k + HUE_BINS) % HUE_BINS].w, 0)
    if (w > bestW) [best, bestW] = [i, w]
  }
  if (best < 0 || bestW < 1) return null
  const sum = { w: 0, r: 0, g: 0, b: 0 }
  for (const k of [-1, 0, 1]) {
    const bin = bins[(best + k + HUE_BINS) % HUE_BINS]
    for (const key of Object.keys(sum)) sum[key] += bin[key]
  }
  const [h, s, l] = rgbToHsl(sum.r / sum.w, sum.g / sum.w, sum.b / sum.w)
  return hslToHex(h, clamp(s, 0.6, 0.95), clamp(l, 0.42, 0.58))
}

/** いろちがいの 影の いろ（form 1 の 中身の ハッシュ → いろ）。さしかえた 絵は ハッシュが かわるので 計算しなおす */
const tintCache = new Map()

/**
 * 配る manifest: versions と、いろちがい（variantOf）ごとの 影の いろ（tint）。
 * tint は form 1 の 絵から きめる（ずかんで まだ 会っていない いろちがいの 影に つかう）
 */
export async function servedManifest(manifest, artDir) {
  const out = versionedManifest(manifest, artDir)
  out.creatures = await Promise.all(
    manifest.creatures.map(async (c) => {
      if (!c.variantOf) return c
      const file = c.forms[0]
      const key = out.versions[file]
      if (!tintCache.has(key)) {
        let tint = null
        try {
          tint = await dominantTint(readFileSync(join(artDir, file)))
        } catch {
          tint = null
        }
        tintCache.set(key, tint)
      }
      const tint = tintCache.get(key)
      return tint ? { ...c, tint } : c
    }),
  )
  return out
}

/**
 * vite の プラグイン: 配る art-manifest.json（dist と dev サーバー）に 絵の ハッシュ（versions）と
 * いろちがいの 影の いろ（tint）を 入れる。絵の URL が 中身で かわるので、さしかえた 絵は キャッシュに のこらない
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
        servedManifest(read(), artDir).then((m) => {
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify(m))
        }, next)
      })
    },
    // public/ の コピーの あと、service worker（closeBundle）を つくる まえに かきかえる
    writeBundle: {
      order: 'post',
      async handler() {
        const m = await servedManifest(read(), artDir)
        writeFileSync(join(outDir, 'art', 'art-manifest.json'), JSON.stringify(m) + '\n')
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
