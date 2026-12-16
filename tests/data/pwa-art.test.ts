import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  allArt,
  ART_CACHE as BUILD_ART_CACHE,
  contentHash,
  dominantTint,
  lazyArt,
  precachedArt,
  pwaArtConfig,
  servedManifest,
  versionedManifest,
} from '../../scripts/lib/pwa-art.mjs'
import sharp from 'sharp'

/** '#rrggbb' → [h(0-360), s, l] */
function hsl(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  if (d === 0) return [0, 0, l]
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, d / (1 - Math.abs(2 * l - 1)), l]
}
import { parseArtManifest } from '../../src/core/art'
import { ART_CACHE, creatureArtUrls, gradeArtUrls } from '../../src/core/artCache'
import { SPECIES } from '../../src/core/monster'

const raw = JSON.parse(readFileSync('public/art/art-manifest.json', 'utf8'))
const m = parseArtManifest(raw)

describe('PWA art config', () => {
  it('precaches only the starters, fallback enemy, title and the grade 1 backgrounds', () => {
    const pre = precachedArt(raw)
    const starterForms = m.creatures.filter((c) => c.kind === 'starter').flatMap((c) => c.forms)
    expect(pre.sort()).toEqual(
      [...starterForms, m.fallbackEnemy.src, m.titleBg!, 'art/bg/map-1.webp', 'art/bg/battle-1.webp'].sort(),
    )
  })

  it('leaves every other art file to the runtime cache (globIgnores), and they all exist', () => {
    const { globIgnores } = pwaArtConfig(raw)
    const lazy = lazyArt(raw)
    expect(globIgnores).toEqual(lazy)
    expect(new Set([...lazy, ...precachedArt(raw)])).toEqual(new Set(allArt(raw)))
    expect(lazy.filter((f) => precachedArt(raw).includes(f))).toEqual([])
    for (const id of ['g1-01', 'g1-boss', 'g1-boss-s1', 'ex-seiryu-1', 'g6-boss']) {
      for (const f of m.byId.get(id)!.forms) expect(lazy).toContain(f)
    }
    expect(lazy).toContain('art/bg/map-2.webp')
    expect(lazy).toContain('art/bg/battle-6.webp')
    for (const f of lazy) expect(existsSync(`public/${f}`), f).toBe(true)
  })

  it('caches art at runtime with CacheFirst under the same cache name the app warms', () => {
    const [rule] = pwaArtConfig(raw).runtimeCaching
    expect(rule.handler).toBe('CacheFirst')
    expect(rule.options?.cacheName).toBe(ART_CACHE)
    expect(BUILD_ART_CACHE).toBe(ART_CACHE)
    expect(rule.options?.expiration?.maxEntries).toBeGreaterThanOrEqual(lazyArt(raw).length)
    const pattern = rule.urlPattern as RegExp
    for (const f of lazyArt(raw)) {
      expect(pattern.test(`https://example.com/app/${f}`), f).toBe(true)
      expect(pattern.test(`https://example.com/app/${f}?v=0123abcdef`), f).toBe(true)
    }
    // プリキャッシュの 絵は ?v= を むしして あたる
    expect(pwaArtConfig(raw).ignoreURLParametersMatching.some((r) => r.test('v'))).toBe(true)
    expect(pattern.test('https://example.com/app/data/grade1.json')).toBe(false)
  })

  it('versions every art file of the manifest, and the app and prefetch use ?v=<hash> URLs', () => {
    const versioned = versionedManifest(raw, 'public/art')
    const versions = versioned.versions as Record<string, string>
    expect(Object.keys(versions).map((f) => `art/${f}`).sort()).toEqual(allArt(raw).sort())
    const vm = parseArtManifest(versioned)
    const forms = vm.byId.get('g1-01')!.forms
    expect(forms[0]).toBe(`art/generated/g1-01-1.webp?v=${versions['generated/g1-01-1.webp']}`)
    expect(vm.areas[2]!.mapBg).toMatch(/^art\/bg\/map-2\.webp\?v=[0-9a-f]{10}$/)
    expect(vm.titleBg).toMatch(/\?v=/)
    expect(vm.fallbackEnemy.src).toMatch(/^art\/fallback-enemy\.svg\?v=/)
    expect(gradeArtUrls(vm, 1, 'seiryu').every((u) => /\?v=[0-9a-f]{10}$/.test(u))).toBe(true)
  })

  it('changing a file’s bytes changes its URL', () => {
    const dir = mkdtempSync(join(tmpdir(), 'elemon-art-'))
    try {
      mkdirSync(join(dir, 'm'))
      const man = {
        creatures: SPECIES.map((s) => ({ id: s, name: s, kind: 'starter', forms: [1, 2, 3].map((n) => `m/${s}-${n}.svg`) })),
        fallbackEnemy: { file: 'm/fallback.svg', name: 'f' },
      }
      for (const f of allArt(man)) writeFileSync(join(dir, f.slice('art/'.length)), 'a')
      const srcOf = (id: string) => parseArtManifest(versionedManifest(man, dir)).byId.get(id)!.forms[0]
      const before = srcOf('seiryu')
      const other = srcOf('byakko')
      writeFileSync(join(dir, 'm/seiryu-1.svg'), 'b')
      const after = srcOf('seiryu')
      expect(after).not.toBe(before)
      expect(after.split('?')[0]).toBe(before.split('?')[0])
      // ほかの 絵の URL は かわらない（キャッシュは そのまま つかえる）
      expect(srcOf('byakko')).toBe(other)
      expect(contentHash(Buffer.from('a'))).not.toBe(contentHash(Buffer.from('b')))
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('dominantTint picks the main saturated hue, ignoring transparent and gray pixels', async () => {
    const W = 16
    const px = Buffer.alloc(W * W * 4) // すけている
    const put = (x: number, y: number, rgba: number[]) => px.set(rgba, (y * W + x) * 4)
    for (let y = 0; y < W; y++) {
      for (let x = 0; x < W; x++) {
        if (x < 4) put(x, y, [128, 128, 128, 255]) // はいいろ（むし）
        else if (x < 12) put(x, y, [30, 90, 230, 255]) // あお（いちばん おおい）
        else if (y < 4) put(x, y, [230, 40, 40, 255]) // すこしの あか
      }
    }
    const png = await sharp(px, { raw: { width: W, height: W, channels: 4 } }).png().toBuffer()
    const tint = await dominantTint(png)
    expect(tint).toMatch(/^#[0-9a-f]{6}$/)
    const [h, , l] = hsl(tint!)
    expect(Math.abs(h - 222)).toBeLessThan(6)
    // ずかんの うすい はいいろの 上でも 見える あかるさ
    expect(l).toBeGreaterThanOrEqual(0.41)
    expect(l).toBeLessThanOrEqual(0.59)
    // あざやかな ところが なければ null（アプリは きまった いろ）
    const gray = await sharp({ create: { width: 8, height: 8, channels: 4, background: { r: 90, g: 90, b: 90, alpha: 1 } } }).png().toBuffer()
    expect(await dominantTint(gray)).toBeNull()
  })

  it('the served manifest has a tint for every shiny variant, refreshed when the art is replaced', async () => {
    const served = await servedManifest(raw, 'public/art')
    const vm = parseArtManifest(served)
    const variants = vm.creatures.filter((c) => c.variantOf)
    expect(variants).toHaveLength(12)
    for (const c of variants) expect(c.tint, c.id).toMatch(/^#[0-9a-f]{6}$/)
    expect(vm.creatures.filter((c) => !c.variantOf).every((c) => c.tint === undefined)).toBe(true)
    // ひかり と かげ は ちがう いろ
    for (const g of [1, 2, 3, 4, 5, 6]) expect(vm.byId.get(`g${g}-boss-s1`)!.tint).not.toBe(vm.byId.get(`g${g}-boss-s2`)!.tint)
    // public の manifest には かかない
    expect(raw.creatures.some((c: { tint?: string }) => c.tint)).toBe(false)

    const dir = mkdtempSync(join(tmpdir(), 'elemon-tint-'))
    try {
      const solid = (r: number, g: number, b: number) =>
        sharp({ create: { width: 8, height: 8, channels: 4, background: { r, g, b, alpha: 1 } } }).png().toBuffer()
      const man = {
        creatures: [
          ...SPECIES.map((s) => ({ id: s, name: s, kind: 'starter', forms: [1, 2, 3].map(() => 'gray.png') })),
          { id: 'b', name: 'b', kind: 'boss', grade: 1, forms: ['gray.png'] },
          { id: 'b-s1', name: 'b', kind: 'boss', grade: 1, variantOf: 'b', forms: ['v.png'] },
        ],
        fallbackEnemy: { file: 'gray.png', name: 'f' },
      }
      writeFileSync(join(dir, 'gray.png'), await solid(120, 120, 120))
      writeFileSync(join(dir, 'v.png'), await solid(220, 30, 30))
      const tintOf = async () => parseArtManifest(await servedManifest(man, dir)).byId.get('b-s1')!.tint!
      expect(hsl(await tintOf())[0]).toBeLessThan(10)
      writeFileSync(join(dir, 'v.png'), await solid(40, 200, 60))
      expect(Math.abs(hsl(await tintOf())[0] - 128)).toBeLessThan(10)
      expect(parseArtManifest(await servedManifest(man, dir)).byId.get('b')!.tint).toBeUndefined()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('every lazy file is warmed by some world (grade + starter) or as an owned creature', () => {
    const warmed = new Set<string>()
    for (const g of [1, 2, 3, 4, 5, 6] as const) {
      for (const s of SPECIES) for (const u of gradeArtUrls(m, g, s)) warmed.add(u)
    }
    for (const u of creatureArtUrls(m, m.creatures.map((c) => c.id))) warmed.add(u)
    expect(lazyArt(raw).filter((f) => !warmed.has(f))).toEqual([])
  })
})
