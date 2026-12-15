// @vitest-environment node
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import { describe, expect, it, vi } from 'vitest'
import { callImageEdit, type RawManifest } from '../../scripts/generate-art.mjs'
import {
  KINDS,
  allJobs,
  applyBackgrounds,
  buildPrompt,
  parseArgs,
  planJobs,
  processBackground,
  validateConfig,
  type BgConfig,
} from '../../scripts/generate-backgrounds.mjs'

const area = (name: string) => ({ name, scene: `${name} scene`, map: `${name} map`, battle: `${name} battle` })
const config = (): BgConfig => ({ areas: { '1': area('meadow'), '2': area('volcano') }, title: 'grand vista' })
const has = (files: string[]) => (rel: string) => files.includes(rel)
const ids = (jobs: { id: string }[]) => jobs.map((j) => j.id)

describe('generate-backgrounds config', () => {
  it('the real backgrounds.json has 6 areas with the planned names and a title', () => {
    const c = validateConfig(JSON.parse(readFileSync('art-source/backgrounds.json', 'utf8')))
    expect(Object.keys(c.areas)).toEqual(['1', '2', '3', '4', '5', '6'])
    expect(Object.values(c.areas).map((a) => a.name)).toEqual([
      'はじまりの そうげん',
      'ほのおの かざん',
      'すなあらしの さばく',
      'なみまの うみ',
      'まよいの もり',
      'そらの しろ',
    ])
    expect(allJobs(c)).toHaveLength(13)
  })

  it('rejects bad configs', () => {
    expect(() => validateConfig(null)).toThrow()
    expect(() => validateConfig({ areas: { '7': area('x') }, title: 't' })).toThrow(/1-6/)
    expect(() => validateConfig({ areas: { '1': { ...area('x'), scene: '' } }, title: 't' })).toThrow(/scene/)
    expect(() => validateConfig({ areas: {}, title: '' })).toThrow(/title/)
  })
})

describe('generate-backgrounds planning', () => {
  it('plans map and battle per area, then the title', () => {
    const { jobs, skipped } = planJobs(config(), { exists: has([]) })
    expect(ids(jobs)).toEqual(['map-1', 'battle-1', 'map-2', 'battle-2', 'title'])
    expect(jobs[0]).toEqual({ id: 'map-1', kind: 'map', area: '1', target: 'bg/map-1.webp' })
    expect(jobs[4]).toEqual({ id: 'title', kind: 'title', area: null, target: 'bg/title.webp' })
    expect(skipped).toEqual([])
  })

  it('--only takes ids or area numbers; existing files are skipped', () => {
    expect(ids(planJobs(config(), { exists: has([]), only: ['2', 'title'] }).jobs)).toEqual(['map-2', 'battle-2', 'title'])
    const p = planJobs(config(), { exists: has(['bg/map-1.webp']), only: ['1'] })
    expect(ids(p.jobs)).toEqual(['battle-1'])
    expect(ids(p.skipped)).toEqual(['map-1'])
    expect(() => planJobs(config(), { exists: has([]), only: ['map-9'] })).toThrow(/map-9/)
  })

  it('parses CLI options', () => {
    expect(parseArgs(['--only=map-1,3', '--dry-run', '--quality', 'high', '--concurrency', '3'], {})).toMatchObject({
      only: ['map-1', '3'],
      dryRun: true,
      quality: 'high',
      concurrency: 3,
    })
    expect(parseArgs([], {})).toMatchObject({ model: 'gpt-image-2.5-sunburst', quality: 'medium', only: null })
    expect(parseArgs([], { IMAGE_MODEL: 'm' }).model).toBe('m')
    expect(() => parseArgs(['--forms', '1'], {})).toThrow()
    expect(() => parseArgs(['--quality', 'ultra'], {})).toThrow()
    expect(() => parseArgs(['--only'], {})).toThrow()
  })

  it('uses portrait for map/title and landscape for battle', () => {
    expect(KINDS.map).toMatchObject({ request: '1024x1536', width: 720, height: 1080, maxBytes: 200 * 1024 })
    expect(KINDS.title).toMatchObject({ request: '1024x1536', width: 720, height: 1080 })
    expect(KINDS.battle).toMatchObject({ request: '1536x1024', width: 720, height: 480, maxBytes: 120 * 1024 })
  })
})

describe('generate-backgrounds prompts', () => {
  const [map1, battle1, , , title] = allJobs(config())
  it('uses the refs for painting style only and forbids characters and text', () => {
    for (const j of [map1, battle1, title]) {
      const p = buildPrompt(j, config())
      expect(p).toMatch(/PAINTING STYLE ONLY/)
      expect(p).toMatch(/dragon must NOT appear/)
      expect(p).toMatch(/No characters at all/)
      expect(p).toMatch(/No text, no letters/)
      expect(p).toMatch(/must not resemble/)
    }
  })

  it('describes the area and the composition per kind', () => {
    const m = buildPrompt(map1, config())
    expect(m).toContain('meadow scene')
    expect(m).toContain('meadow map')
    expect(m).not.toContain('meadow battle')
    expect(m).toMatch(/WORLD MAP/)
    expect(m).toMatch(/Do NOT draw any path/)
    const b = buildPrompt(battle1, config())
    expect(b).toContain('meadow battle')
    expect(b).toMatch(/lower third is a clear, flat, open ground/)
    const t = buildPrompt(title, config())
    expect(t).toContain('grand vista')
    expect(t).toMatch(/title-screen/)
  })
})

describe('generate-backgrounds manifest', () => {
  const base = (): RawManifest => ({ creatures: [], fallbackEnemy: { file: 'f.svg', name: 'f' } })

  it('adds an area only when both its map and battle exist, plus titleBg', () => {
    const files = ['bg/map-1.webp', 'bg/battle-1.webp', 'bg/map-2.webp']
    const m = applyBackgrounds(base(), config(), has(files))
    expect(m.areas).toEqual({ '1': { name: 'meadow', mapBg: 'bg/map-1.webp', battleBg: 'bg/battle-1.webp' } })
    expect(m.titleBg).toBeUndefined()
    const all = applyBackgrounds(m, config(), has([...files, 'bg/battle-2.webp', 'bg/title.webp']))
    expect(Object.keys(all.areas!)).toEqual(['1', '2'])
    expect(all.titleBg).toBe('bg/title.webp')
    expect(applyBackgrounds(base(), config(), has([]))).toEqual(base())
  })

  it('keeps areas that are not in the config and sorts by grade', () => {
    const m = { ...base(), areas: { '5': { name: 'old', mapBg: 'a.webp', battleBg: 'b.webp' } } }
    const out = applyBackgrounds(m, config(), has(['bg/map-2.webp', 'bg/battle-2.webp']))
    expect(Object.keys(out.areas!)).toEqual(['2', '5'])
    expect(out.areas!['5'].name).toBe('old')
  })
})

describe('generate-backgrounds image helpers (no network)', () => {
  it('callImageEdit can ask for an opaque portrait image', async () => {
    const fetchImpl = vi.fn(async (_url: string, _init: { method: string; headers: Record<string, string>; body: FormData }) => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ data: [{ b64_json: Buffer.from('PNG').toString('base64') }] }),
    }))
    await callImageEdit({ apiKey: 'k', model: 'm', quality: 'medium', prompt: 'p', images: [], size: '1024x1536', background: 'opaque', fetchImpl })
    const fd = fetchImpl.mock.calls[0][1].body
    expect(fd.get('size')).toBe('1024x1536')
    expect(fd.get('background')).toBe('opaque')
  })

  it('processBackground crops to the exact size as an opaque WebP under the limit', async () => {
    // ノイズの多い画像でも 上限に おさまる
    const w = 1024
    const h = 1536
    const noise = Buffer.alloc(w * h * 3)
    for (let i = 0; i < noise.length; i++) noise[i] = (i * 2654435761) >>> 24
    const input = await sharp(noise, { raw: { width: w, height: h, channels: 3 } }).png().toBuffer()
    const out = await processBackground(input, 'map')
    const meta = await sharp(out).metadata()
    expect(meta.format).toBe('webp')
    expect([meta.width, meta.height]).toEqual([720, 1080])
    expect(meta.hasAlpha).toBe(false)
    const flat = await sharp({ create: { width: 1536, height: 1024, channels: 4, background: { r: 10, g: 200, b: 90, alpha: 1 } } }).png().toBuffer()
    const b = await processBackground(flat, 'battle')
    expect([(await sharp(b).metadata()).width, (await sharp(b).metadata()).height]).toEqual([720, 480])
    expect(b.length).toBeLessThanOrEqual(KINDS.battle.maxBytes)
  })
})
