// @vitest-environment node
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import { describe, expect, it, vi } from 'vitest'
import {
  buildBasePrompt,
  buildEvolvePrompt,
  buildFromPrevPrompt,
  callImageEdit,
  formatManifest,
  jobInputs,
  parseArgs,
  planFromPrev,
  planJobs,
  processImage,
  stageScale,
  targetRel,
  updateManifestForm,
  withRetry,
  type RawManifest,
} from '../../scripts/generate-art.mjs'

const creature = (id: string, kind: string, grade?: number, count = kind === 'starter' ? 3 : 3) => ({
  id,
  name: `${id}-name`,
  kind,
  ...(grade === undefined ? {} : { grade }),
  forms: Array.from({ length: count }, (_, i) => `old/${id}-${i + 1}.svg`),
})

const manifest = (): RawManifest => ({
  creatures: [
    creature('seiryu', 'starter'),
    creature('byakko', 'starter'),
    creature('g1-01', 'enemy', 1),
    creature('g1-02', 'enemy', 1, 2),
    creature('g1-03', 'enemy', 1, 1),
    creature('g1-boss', 'boss', 1),
  ],
  fallbackEnemy: { file: 'fallback-enemy.svg', name: 'まもの' },
})

const has = (files: string[]) => (rel: string) => files.includes(rel)
const keys = (jobs: { id: string; form: number }[]) => jobs.map((j) => `${j.id}-${j.form}`)

describe('generate-art planning', () => {
  it('plans every form 1 first, then higher forms, with exactly as many forms as each creature has', () => {
    const { jobs, apiCount } = planJobs(manifest(), { exists: has([]) })
    expect(keys(jobs)).toEqual([
      'seiryu-1', 'byakko-1', 'g1-01-1', 'g1-02-1', 'g1-03-1', 'g1-boss-1',
      'seiryu-2', 'byakko-2', 'g1-01-2', 'g1-02-2', 'g1-boss-2',
      'seiryu-3', 'byakko-3', 'g1-01-3', 'g1-boss-3',
    ])
    expect(jobs.filter((j) => j.id === 'seiryu').every((j) => j.mode === 'copy')).toBe(true)
    expect(jobs.find((j) => j.id === 'byakko' && j.form === 1)!.mode).toBe('base')
    expect(jobs.find((j) => j.id === 'g1-01' && j.form === 3)!.mode).toBe('evolve')
    expect(jobs.find((j) => j.id === 'g1-02' && j.form === 2)!.total).toBe(2)
    expect(jobs[0].target).toBe('generated/seiryu-1.webp')
    expect(apiCount).toBe(15 - 3)
  })

  it('skips the seiryu copies when the targets already exist', () => {
    const { jobs, skipped } = planJobs(manifest(), {
      exists: has(['generated/seiryu-1.webp', 'generated/seiryu-2.webp', 'generated/seiryu-3.webp']),
      only: ['seiryu'],
    })
    expect(jobs).toEqual([])
    expect(skipped).toHaveLength(3)
  })

  it('skips targets that already exist', () => {
    const { jobs, skipped } = planJobs(manifest(), {
      exists: has(['generated/g1-01-1.webp', 'generated/g1-01-2.webp']),
      only: ['g1-01'],
    })
    expect(keys(jobs)).toEqual(['g1-01-3'])
    expect(jobs[0].mode).toBe('evolve')
    expect(skipped.map((s) => `${s.id}-${s.form}:${s.reason}`)).toEqual(['g1-01-1:exists', 'g1-01-2:exists'])
  })

  it('--only and --forms filter; higher forms need form 1', () => {
    const p = planJobs(manifest(), { exists: has(['generated/byakko-1.webp']), only: ['byakko', 'g1-boss'], forms: [2] })
    expect(keys(p.jobs)).toEqual(['byakko-2'])
    expect(p.skipped.map((s) => `${s.id}-${s.form}:${s.reason}`)).toEqual(['g1-boss-2:no-base'])
    expect(() => planJobs(manifest(), { exists: has([]), only: ['nope'] })).toThrow(/nope/)
  })

  it('--limit counts API images only (seiryu copies are free)', () => {
    const p = planJobs(manifest(), { exists: has([]), limit: 2 })
    expect(keys(p.jobs.filter((j) => j.mode !== 'copy'))).toEqual(['byakko-1', 'g1-01-1'])
    expect(p.apiCount).toBe(2)
    expect(p.jobs.filter((j) => j.mode === 'copy')).toHaveLength(3)
    // g1-boss form 1 is cut by the limit, so its later forms have no base
    expect(p.skipped.find((s) => s.id === 'g1-boss' && s.form === 1)!.reason).toBe('limit')
    expect(p.skipped.find((s) => s.id === 'g1-boss' && s.form === 2)!.reason).toBe('no-base')
  })

  it('jobInputs sends the 3 style refs for form 1 and the own form 1 (+ same-stage ref for starters) later', () => {
    const refs = ['r1', 'r2', 'r3']
    const gen = (rel: string) => `ART/${rel}`
    const { jobs } = planJobs(manifest(), { exists: has([]) })
    const find = (id: string, form: number) => jobs.find((j) => j.id === id && j.form === form)!
    expect(jobInputs(find('g1-01', 1), refs, gen)).toEqual(refs)
    expect(jobInputs(find('g1-01', 2), refs, gen)).toEqual(['ART/generated/g1-01-1.webp'])
    expect(jobInputs(find('byakko', 2), refs, gen)).toEqual(['ART/generated/byakko-1.webp', 'r2'])
    expect(jobInputs(find('seiryu', 3), refs, gen)).toEqual(['r3'])
  })

  it('parses CLI options', () => {
    const o = parseArgs(['--only', 'g1-01,g1-02', '--forms=1,2', '--limit', '3', '--dry-run', '--quality', 'high', '--concurrency', '4'], {})
    expect(o).toMatchObject({ only: ['g1-01', 'g1-02'], forms: [1, 2], limit: 3, dryRun: true, quality: 'high', concurrency: 4 })
    expect(parseArgs([], { IMAGE_MODEL: 'm-env' }).model).toBe('m-env')
    expect(parseArgs(['--model', 'm-cli'], { IMAGE_MODEL: 'm-env' }).model).toBe('m-cli')
    expect(parseArgs([], {})).toMatchObject({ model: 'gpt-image-2.5-sunburst', quality: 'medium', concurrency: 2, limit: Infinity })
    expect(() => parseArgs(['--quality', 'ultra'], {})).toThrow()
    expect(() => parseArgs(['--forms', 'x'], {})).toThrow()
    expect(() => parseArgs(['--bogus'], {})).toThrow()
  })
})

describe('generate-art --from-prev', () => {
  const evolutions = {
    _comment: 'x',
    seiryu: { redo: [2], changes: ['a', 'b'] },
    'g1-01': { redo: [2, 3], changes: ['two horns grow', 'big wings grow'] },
    'g1-02': { redo: [], changes: ['a cape'] },
    'g1-boss': { redo: [3], changes: ['x', 'a crown'] },
  }

  it('parses the flag', () => {
    expect(parseArgs([]).fromPrev).toBe(false)
    expect(parseArgs(['--from-prev']).fromPrev).toBe(true)
  })

  it('plans only the redo forms (seiryu too), form 2 before form 3, each from the previous form', () => {
    const { jobs, apiCount } = planFromPrev(manifest(), evolutions)
    expect(keys(jobs)).toEqual(['seiryu-2', 'g1-01-2', 'g1-01-3', 'g1-boss-3'])
    expect(apiCount).toBe(4)
    const j = jobs[2]
    expect(j).toMatchObject({ mode: 'from-prev', prev: 'generated/g1-01-2.webp', target: 'generated/g1-01-3.webp', change: 'big wings grow' })
    expect(jobInputs(j, [], (r) => `ART/${r}`)).toEqual(['ART/generated/g1-01-2.webp'])
    expect(keys(planFromPrev(manifest(), evolutions, { only: ['g1-boss'] }).jobs)).toEqual(['g1-boss-3'])
    expect(keys(planFromPrev(manifest(), evolutions, { forms: [2] }).jobs)).toEqual(['seiryu-2', 'g1-01-2'])
    expect(keys(planFromPrev(manifest(), evolutions, { limit: 1 }).jobs)).toEqual(['seiryu-2'])
    expect(() => planFromPrev(manifest(), evolutions, { only: ['nope'] })).toThrow(/unknown id/)
    expect(() => planFromPrev(manifest(), { 'g1-01': { redo: [3], changes: ['a'] } })).toThrow(/no change/)
  })

  it('the prompt asks for a real transformation (new silhouette) and keeps identity and facing', () => {
    const p = buildFromPrevPrompt({ name: 'ぷるりん', kind: 'enemy', grade: 1 }, 'a green slime', 2, 3, 'it becomes a pupa')
    expect(p).toMatch(/it becomes a pupa/)
    expect(p).toMatch(/SILHOUETTE clearly different/)
    expect(p).toMatch(/NOT the same drawing with a few extra parts/)
    expect(p).toMatch(/face character/)
    expect(p).toMatch(/middle form/)
    expect(p).toMatch(/facing LEFT/)
    expect(buildFromPrevPrompt({ name: 'x', kind: 'enemy' }, 'd', 3, 3, 'c')).toMatch(/FINAL form/)
    expect(buildFromPrevPrompt({ name: 'x', kind: 'starter' }, 'd', 3, 3, 'c')).toMatch(/facing RIGHT/)
  })
})

describe('generate-art prompts', () => {
  it('form 1 uses the refs only as style, faces by kind, and forbids text', () => {
    const enemy = buildBasePrompt({ name: 'ぷるりん', kind: 'enemy', grade: 1 }, 'a green slime', 3)
    expect(enemy).toMatch(/ONLY to learn the ART STYLE/)
    expect(enemy).toMatch(/NEW, ORIGINAL/)
    expect(enemy).toContain('a green slime')
    expect(enemy).toContain('ぷるりん')
    expect(enemy).toContain('facing LEFT')
    expect(enemy).not.toContain('facing RIGHT')
    expect(enemy).toContain('stage 1 of 3')
    expect(enemy).toMatch(/Transparent background/)
    expect(enemy).toMatch(/No text, no letters/)
    expect(enemy).toMatch(/not scary/)
    expect(enemy).toContain('its 3 growth stages')
    const starter = buildBasePrompt({ name: 'びゃっこ', kind: 'starter' }, 'a white tiger', 3)
    expect(starter).toContain('facing RIGHT')
    expect(starter).toContain('stage 1 of 3')
    expect(buildBasePrompt({ name: 'boss', kind: 'boss', grade: 2 }, 'x', 2)).toMatch(/boss of grade 2/)
    expect(buildBasePrompt({ name: 'boss', kind: 'boss', grade: 2 }, 'x', 2)).toContain('stage 1 of 2')
    expect(buildBasePrompt({ name: 'x', kind: 'enemy', grade: 1 }, 'x', 1)).toMatch(/only 1 stage/)
    // 最初の3匹の とくべつな レアモンスターは「めずらしい」と つたえる（向きは 敵と同じ 左）
    const rare = buildBasePrompt({ name: 'r', kind: 'enemy', grade: 3, exclusiveTo: 'seiryu' }, 'x', 2)
    expect(rare).toMatch(/RARE wild monster/)
    expect(rare).toContain('facing LEFT')
    expect(enemy).not.toMatch(/RARE/)
  })

  it('planJobs passes exclusiveTo through to the jobs', () => {
    const m = manifest()
    m.creatures.push({ ...creature('ex-seiryu-1', 'enemy', 1, 2), exclusiveTo: 'seiryu', rareGrades: [1, 2] })
    const { jobs } = planJobs(m, { exists: has([]), only: ['ex-seiryu-1'] })
    expect(jobs.map((j) => j.exclusiveTo)).toEqual(['seiryu', 'seiryu'])
    expect(buildEvolvePrompt(jobs[1], 'd', 2, 2)).toMatch(/RARE wild monster/)
  })

  it('planJobs passes rare (common rares) through; their prompts say RARE', () => {
    const m = manifest()
    m.creatures.push({ ...creature('rare-g2', 'enemy', 2, 2), rare: true, rareGrades: [2] })
    const { jobs } = planJobs(m, { exists: has([]), only: ['rare-g2'] })
    expect(jobs.map((j) => j.rare)).toEqual([true, true])
    expect(buildBasePrompt(jobs[0], 'd', 2)).toMatch(/RARE wild monster/)
  })

  it('higher forms describe the stage and keep identity and facing', () => {
    const p2 = buildEvolvePrompt({ name: 'ぷるりん', kind: 'enemy', grade: 1 }, 'a green slime', 2, 3)
    expect(p2).toContain('stage 2 of 3')
    expect(buildEvolvePrompt({ name: 'x', kind: 'enemy', grade: 1 }, 'd', 2, 2)).toMatch(/stage 2 of 2: its final, strongest form/)
    expect(p2).toMatch(/SAME character/)
    expect(p2).toMatch(/same main colors/)
    expect(p2).toContain('facing LEFT')
    expect(p2).toMatch(/No text/)
    expect(p2).not.toMatch(/second image/)
    expect(buildEvolvePrompt({ name: 'x', kind: 'enemy', grade: 1 }, 'd', 3, 3)).toMatch(/stage 3 of 3: its final, strongest form/)
    const s2 = buildEvolvePrompt({ name: 'びゃっこ', kind: 'starter' }, 'a white tiger', 2, 3)
    expect(s2).toContain('stage 2 of 3')
    expect(s2).toContain('facing RIGHT')
    expect(s2).toMatch(/second image shows a DIFFERENT character/)
  })
})

describe('generate-art manifest evolveNotes', () => {
  it('formatManifest keeps evolveNotes', () => {
    const m = manifest()
    m.creatures[2] = { ...m.creatures[2], evolveNotes: ['つのが はえた！', 'つばさが はえた！'] }
    const back = JSON.parse(formatManifest(m))
    expect(back.creatures[2].evolveNotes).toEqual(['つのが はえた！', 'つばさが はえた！'])
    expect(back).toEqual(JSON.parse(JSON.stringify(m)))
  })
})

describe('generate-art manifest', () => {
  it('updates one form and keeps every other entry', () => {
    const before = manifest()
    const after = updateManifestForm(before, 'g1-01', 2, targetRel('g1-01', 2))
    expect(after.creatures.find((c) => c.id === 'g1-01')!.forms).toEqual([
      'old/g1-01-1.svg',
      'generated/g1-01-2.webp',
      'old/g1-01-3.svg',
    ])
    expect(after.creatures.filter((c) => c.id !== 'g1-01')).toEqual(before.creatures.filter((c) => c.id !== 'g1-01'))
    expect(after.fallbackEnemy).toEqual(before.fallbackEnemy)
    expect(before.creatures[2].forms[1]).toBe('old/g1-01-2.svg')
    expect(() => updateManifestForm(before, 'nope', 1, 'x')).toThrow()
    expect(() => updateManifestForm(before, 'g1-01', 4, 'x')).toThrow()
  })

  it('formats the real manifest byte-for-byte (one creature per line)', () => {
    const text = readFileSync('public/art/art-manifest.json', 'utf8')
    expect(formatManifest(JSON.parse(text))).toBe(text)
    const updated = formatManifest(updateManifestForm(JSON.parse(text), 'g1-01', 1, 'generated/g1-01-1.webp'))
    expect(updated.split('\n').length).toBe(text.split('\n').length)
    expect(updated).toContain('"forms": ["generated/g1-01-1.webp", ')
    // ずかんの せつめいも そのまま のこる
    const desc = (JSON.parse(text) as RawManifest).creatures.find((c) => c.id === 'g1-01')!.description!
    expect(desc).toBeTruthy()
    expect((JSON.parse(updated) as RawManifest).creatures.find((c) => c.id === 'g1-01')!.description).toBe(desc)
  })

  it('keeps stats between the forms and the description', () => {
    const m = {
      creatures: [{ id: 'a', name: 'A', kind: 'enemy', grade: 1, forms: ['a-1.webp'], stats: { atk: 9, hp: 110 }, description: 'x' }],
      fallbackEnemy: { file: 'f.svg', name: 'f' },
    } as RawManifest
    const text = formatManifest(m)
    expect(text).toContain('"forms": ["a-1.webp"], "stats": { "atk": 9, "hp": 110 }, "description": "x" }')
    expect(JSON.parse(text)).toEqual(m)
  })

  it('keeps variantOf and description, after the forms, on the same line', () => {
    const m: RawManifest = {
      creatures: [
        { id: 'b', name: 'B', kind: 'boss', grade: 1, forms: ['b-1.webp'], description: 'つよい "ボス"' },
        { id: 'b-s1', name: 'B2', kind: 'boss', grade: 1, variantOf: 'b', forms: ['b-s1-1.webp'] },
      ],
      fallbackEnemy: { file: 'f.svg', name: 'f' },
    }
    const text = formatManifest(m)
    expect(text).toContain('{ "id": "b", "name": "B", "kind": "boss", "grade": 1, "forms": ["b-1.webp"], "description": "つよい \\"ボス\\"" }')
    expect(text).toContain('"variantOf": "b", "forms": ["b-s1-1.webp"] }')
    expect(JSON.parse(text)).toEqual(m)
  })

  it('keeps exclusiveTo and rareGrades (starter-exclusive rares) on the same line, before the forms', () => {
    const m: RawManifest = {
      creatures: [
        { id: 'ex-seiryu-1', name: 'R', kind: 'enemy', grade: 1, exclusiveTo: 'seiryu', rareGrades: [1, 2], forms: ['r-1.webp'], description: 'd' },
      ],
      fallbackEnemy: { file: 'f.svg', name: 'f' },
    }
    const text = formatManifest(m)
    expect(text).toContain(
      '{ "id": "ex-seiryu-1", "name": "R", "kind": "enemy", "grade": 1, "exclusiveTo": "seiryu", "rareGrades": [1, 2], "forms": ["r-1.webp"], "description": "d" }',
    )
    expect(JSON.parse(text)).toEqual(m)
    const updated = JSON.parse(formatManifest(updateManifestForm(m, 'ex-seiryu-1', 1, 'generated/ex-seiryu-1-1.webp')))
    expect(updated.creatures[0]).toMatchObject({ exclusiveTo: 'seiryu', rareGrades: [1, 2] })
  })

  it('keeps rare: true (common rares) before rareGrades', () => {
    const m: RawManifest = {
      creatures: [{ id: 'rare-g2', name: 'C', kind: 'enemy', grade: 2, rare: true, rareGrades: [2], forms: ['c-1.webp'] }],
      fallbackEnemy: { file: 'f.svg', name: 'f' },
    }
    const text = formatManifest(m)
    expect(text).toContain('"grade": 2, "rare": true, "rareGrades": [2], "forms": ["c-1.webp"] }')
    expect(JSON.parse(text)).toEqual(m)
  })

  it('keeps areas (one per line), titleBg and unknown top-level keys', () => {
    const m = {
      ...manifest(),
      areas: {
        '1': { name: 'はじまりの そうげん', mapBg: 'bg/map-1.webp', battleBg: 'bg/battle-1.webp' },
        '2': { name: 'ほのおの かざん', mapBg: 'bg/map-2.webp', battleBg: 'bg/battle-2.webp' },
      },
      titleBg: 'bg/title.webp',
      extra: { a: 1 },
    } as RawManifest
    const text = formatManifest(m)
    expect(JSON.parse(text)).toEqual(m)
    expect(text).toContain('\n    "1": { "name": "はじまりの そうげん", "mapBg": "bg/map-1.webp", "battleBg": "bg/battle-1.webp" },\n')
    expect(text).toContain('\n  "titleBg": "bg/title.webp",\n')
    // 1ぴきの form を かえても areas と titleBg は のこる
    const updated = JSON.parse(formatManifest(updateManifestForm(m, 'g1-01', 1, 'generated/g1-01-1.webp')))
    expect(updated.areas).toEqual(m.areas)
    expect(updated.titleBg).toBe('bg/title.webp')
    expect(formatManifest({ ...manifest(), areas: {} })).toContain('"areas": {}')
  })
})

describe('generate-art API and image helpers (no network)', () => {
  it('callImageEdit sends multipart edits with the style images', async () => {
    const fetchImpl = vi.fn(async (_url: string, _init: { method: string; headers: Record<string, string>; body: FormData }) => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ data: [{ b64_json: Buffer.from('PNG').toString('base64') }], usage: { total_tokens: 7 } }),
    }))
    const res = await callImageEdit({
      apiKey: 'sk-test',
      model: 'm',
      quality: 'low',
      prompt: 'p',
      images: [
        { data: new Uint8Array([1]), name: 'a.png', mime: 'image/png' },
        { data: new Uint8Array([2]), name: 'b.png', mime: 'image/png' },
      ],
      fetchImpl,
    })
    expect(res.png.toString()).toBe('PNG')
    expect(res.usage).toEqual({ total_tokens: 7 })
    const [url, init] = fetchImpl.mock.calls[0]
    expect(url).toBe('https://api.openai.com/v1/images/edits')
    expect(init.headers).toEqual({ Authorization: 'Bearer sk-test' })
    const fd = init.body
    expect(fd.getAll('image[]')).toHaveLength(2)
    expect(fd.get('background')).toBe('transparent')
    expect(fd.get('output_format')).toBe('png')
    expect(fd.get('size')).toBe('1536x1024')
    expect(fd.get('quality')).toBe('low')
  })

  it('callImageEdit reports HTTP errors with status and hides the key', async () => {
    const fetchImpl = async () => ({
      ok: false,
      status: 400,
      text: async () => JSON.stringify({ error: { message: 'rejected by safety system sk-secret' } }),
      headers: { get: () => null },
    })
    await expect(
      callImageEdit({ apiKey: 'sk-secret', model: 'm', quality: 'low', prompt: 'p', images: [], fetchImpl }),
    ).rejects.toMatchObject({ status: 400, message: 'rejected by safety system [key]' })
  })

  it('withRetry retries 429/5xx up to 3 times but not 400', async () => {
    const sleep = vi.fn(async () => {})
    let calls = 0
    const flaky = async () => {
      calls++
      if (calls < 3) throw Object.assign(new Error('busy'), { status: calls === 1 ? 429 : 503 })
      return 'ok'
    }
    await expect(withRetry(flaky, { sleep })).resolves.toBe('ok')
    expect(sleep).toHaveBeenCalledTimes(2)
    calls = 0
    const bad = async () => {
      calls++
      throw Object.assign(new Error('moderation'), { status: 400 })
    }
    await expect(withRetry(bad, { sleep })).rejects.toThrow('moderation')
    expect(calls).toBe(1)
    calls = 0
    const down = async () => {
      calls++
      throw Object.assign(new Error('down'), { status: 500 })
    }
    await expect(withRetry(down, { sleep })).rejects.toThrow('down')
    expect(calls).toBe(4)
  })

  it('processImage trims transparent margins and fits into a 600x400 WebP', async () => {
    const input = await sharp({ create: { width: 1536, height: 1024, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([
        {
          input: await sharp({ create: { width: 200, height: 400, channels: 4, background: { r: 200, g: 40, b: 40, alpha: 1 } } }).png().toBuffer(),
          left: 100,
          top: 300,
        },
      ])
      .png()
      .toBuffer()
    const out = await processImage(input)
    const meta = await sharp(out).metadata()
    expect(meta.format).toBe('webp')
    expect([meta.width, meta.height]).toEqual([600, 400])
    expect(meta.hasAlpha).toBe(true)
    // the 1:2 red block fills the height (minus margins), centered
    const { data, info } = await sharp(out).raw().toBuffer({ resolveWithObject: true })
    const alphaAt = (x: number, y: number) => data[(y * info.width + x) * info.channels + 3]
    expect(alphaAt(300, 200)).toBeGreaterThan(200)
    expect(alphaAt(300, 20)).toBeGreaterThan(200)
    expect(alphaAt(5, 200)).toBe(0)
    expect(out.length).toBeLessThan(80 * 1024)
    // earlier forms are drawn smaller, standing on the same bottom line
    const small = await processImage(input, 0.78)
    const s = await sharp(small).raw().toBuffer({ resolveWithObject: true })
    const sAlpha = (x: number, y: number) => s.data[(y * s.info.width + x) * s.info.channels + 3]
    expect([s.info.width, s.info.height]).toEqual([600, 400])
    expect(sAlpha(300, 20)).toBe(0)
    expect(sAlpha(300, 380)).toBeGreaterThan(200)
  })

  it('stageScale makes earlier forms smaller', () => {
    expect(stageScale(1, 1)).toBe(1)
    expect(stageScale(1, 2)).toBeLessThan(stageScale(2, 2))
    expect(stageScale(2, 2)).toBe(1)
    expect(stageScale(1, 3)).toBeLessThan(stageScale(2, 3))
    expect(stageScale(2, 3)).toBeLessThan(stageScale(3, 3))
  })
})
