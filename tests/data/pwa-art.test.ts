import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  allArt,
  ART_CACHE as BUILD_ART_CACHE,
  contentHash,
  lazyArt,
  precachedArt,
  pwaArtConfig,
  versionedManifest,
} from '../../scripts/lib/pwa-art.mjs'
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

  it('every lazy file is warmed by some world (grade + starter) or as an owned creature', () => {
    const warmed = new Set<string>()
    for (const g of [1, 2, 3, 4, 5, 6] as const) {
      for (const s of SPECIES) for (const u of gradeArtUrls(m, g, s)) warmed.add(u)
    }
    for (const u of creatureArtUrls(m, m.creatures.map((c) => c.id))) warmed.add(u)
    expect(lazyArt(raw).filter((f) => !warmed.has(f))).toEqual([])
  })
})
