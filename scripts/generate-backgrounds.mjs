// OpenAI Image API で、エリア（学年）ごとの マップ背景・戦闘背景と タイトル背景を つくる。
//
//   npm run generate-backgrounds -- --dry-run            … 予定と プロンプトを 表示（通信も書き込みもしない）
//   npm run generate-backgrounds -- --only map-1         … map-1 だけ つくる
//   npm run generate-backgrounds -- --only 3,title       … 3年の マップと戦闘、タイトルを つくる
//   npm run generate-backgrounds                         … たりない背景を ぜんぶ つくる（13まい）
//
// 情景の説明は art-source/backgrounds.json（英語）。絵のタッチは art-source/seiryu/ の3まいを 見本に する（青竜は 描かない）。
// 出力は public/art/bg/<id>.webp。すでにあるファイルは つくらない（けせば つくりなおす）。
// できるたびに public/art/art-manifest.json の areas（マップと戦闘が そろった学年）と titleBg を書きかえる。
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { formatManifest } from './lib/art-manifest.mjs'
import {
  ART,
  DEFAULT_MODEL,
  DEFAULT_QUALITY,
  MANIFEST,
  MISSING_KEY_HELP,
  QUALITIES,
  SEIRYU_DIR,
  SOURCE,
  STYLE_REFS,
  callImageEdit,
  findStyleRefs,
  kb,
  makeUsage,
  readImage,
  runPool,
  withRetry,
} from './lib/image-api.mjs'

const CONFIG = join(SOURCE, 'backgrounds.json')

/** 種類ごとの 大きさ（API に たのむ大きさ → WebP の大きさ）と ファイルの上限 */
export const KINDS = {
  map: { request: '1024x1536', width: 720, height: 1080, maxBytes: 200 * 1024 },
  battle: { request: '1536x1024', width: 720, height: 480, maxBytes: 120 * 1024 },
  title: { request: '1024x1536', width: 720, height: 1080, maxBytes: 200 * 1024 },
}
export const bgRel = (id) => `bg/${id}.webp`

const USAGE = `usage: npm run generate-backgrounds -- [options]
  --only <list>       only these (comma-separated): map-1, battle-3, title, or an area number (3 = map-3 and battle-3)
  --dry-run           print the plan and prompts; no network, no file writes
  --model <name>      image model (default: env IMAGE_MODEL or ${DEFAULT_MODEL})
  --quality <q>       ${QUALITIES.join('|')} (default: ${DEFAULT_QUALITY})
  --concurrency <n>   parallel API calls (default: 2)`

/** CLI 引数を読む。まちがいは Error を投げる */
export function parseArgs(argv, env = {}) {
  const opts = { only: null, dryRun: false, model: env.IMAGE_MODEL || DEFAULT_MODEL, quality: DEFAULT_QUALITY, concurrency: 2, help: false }
  const args = []
  for (const a of argv) {
    const eq = a.startsWith('--') ? a.indexOf('=') : -1
    if (eq > 0) args.push(a.slice(0, eq), a.slice(eq + 1))
    else args.push(a)
  }
  const value = (i, name) => {
    const v = args[i + 1]
    if (v === undefined || v.startsWith('--')) throw new Error(`${name} needs a value\n${USAGE}`)
    return v
  }
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    switch (a) {
      case '--only':
        opts.only = value(i, a).split(',').map((s) => s.trim()).filter(Boolean)
        i++
        break
      case '--dry-run':
        opts.dryRun = true
        break
      case '--model':
        opts.model = value(i, a)
        i++
        break
      case '--quality':
        opts.quality = value(i, a)
        if (!QUALITIES.includes(opts.quality)) throw new Error(`--quality must be one of ${QUALITIES.join(', ')}`)
        i++
        break
      case '--concurrency': {
        const n = Number(value(i, a))
        if (!Number.isInteger(n) || n < 1) throw new Error(`--concurrency must be a positive integer`)
        opts.concurrency = n
        i++
        break
      }
      case '--help':
      case '-h':
        opts.help = true
        break
      default:
        throw new Error(`unknown option "${a}"\n${USAGE}`)
    }
  }
  return opts
}

/** backgrounds.json を たしかめる。まちがいは Error */
export function validateConfig(config) {
  if (!config || typeof config !== 'object' || !config.areas || typeof config.areas !== 'object') throw new Error('backgrounds.json: areas required')
  for (const [k, a] of Object.entries(config.areas)) {
    if (!/^[1-6]$/.test(k)) throw new Error(`backgrounds.json: area key "${k}" must be 1-6`)
    for (const f of ['name', 'scene', 'map', 'battle']) {
      if (typeof a?.[f] !== 'string' || !a[f].trim()) throw new Error(`backgrounds.json: areas.${k}.${f} required`)
    }
  }
  if (typeof config.title !== 'string' || !config.title.trim()) throw new Error('backgrounds.json: title required')
  return config
}

/** すべての背景の しごと（エリア順に map, battle、さいごに title） */
export function allJobs(config) {
  const jobs = []
  for (const area of Object.keys(config.areas).sort((a, b) => Number(a) - Number(b))) {
    for (const kind of ['map', 'battle']) jobs.push({ id: `${kind}-${area}`, kind, area, target: bgRel(`${kind}-${area}`) })
  }
  jobs.push({ id: 'title', kind: 'title', area: null, target: bgRel('title') })
  return jobs
}

/** 作る予定を立てる。exists(rel) は public/art/ からの相対パス */
export function planJobs(config, { exists, only = null }) {
  const jobs = allJobs(config)
  let picked = jobs
  if (only) {
    const unknown = only.filter((o) => !jobs.some((j) => j.id === o || j.area === o))
    if (unknown.length) throw new Error(`unknown background(s) in --only: ${unknown.join(', ')}`)
    picked = jobs.filter((j) => only.includes(j.id) || (j.area !== null && only.includes(j.area)))
  }
  const todo = []
  const skipped = []
  for (const j of picked) (exists(j.target) ? skipped : todo).push(j)
  return { jobs: todo, skipped }
}

const STYLE_LINES = [
  `The ${STYLE_REFS} reference images show an existing character (a blue dragon). They define the PAINTING STYLE ONLY: line weight, shading, coloring approach, brightness and level of detail.`,
  'The dragon must NOT appear in the image. Do not draw it, any part of it, or anything shaped like it.',
]

const COMMON_RULES = [
  'No characters at all: no monsters, no creatures, no animals, no birds, no people, no faces.',
  'No text, no letters, no numbers, no signs with writing, no logo, no title, no signature, no watermark anywhere in the image.',
  'No UI elements, no frame, no border, no vignette box. Fully opaque, painted edge to edge.',
  "Child-friendly for elementary school kids: bright, colorful, cheerful and inviting; never scary, gloomy or violent.",
  'An original fantasy world: it must not resemble the maps, places or style of any existing game, anime or other franchise.',
]

const COMPOSITION = {
  map: [
    'Composition: one region of an illustrated fantasy game WORLD MAP, seen from high above at a slight angle (top-down-ish), portrait orientation.',
    'Put terrain features and landmarks mostly toward the left and right edges and keep plenty of open, fairly even ground running from the bottom to the top through the middle,',
    'so that a winding path and round stage markers can be drawn on top of it later.',
    'Do NOT draw any path, road, trail, bridge line, markers, pins, flags, arrows or numbers.',
  ],
  battle: [
    'Composition: a side-view landscape backdrop for a turn-based monster battle scene, landscape orientation, eye-level view.',
    'Scenery and horizon in the upper two-thirds. The lower third is a clear, flat, open ground area with no obstacles,',
    'where two monsters will be placed later facing each other (one on the left, one on the right). Keep the center uncluttered.',
  ],
  title: [
    'Composition: a title-screen background, portrait orientation.',
    'Keep the upper part (sky) fairly calm so a game logo can be placed there later, and keep the lower middle open so a hero monster can be placed there later.',
  ],
}

/** 背景の プロンプト */
export function buildPrompt(job, config) {
  const area = job.area !== null ? config.areas[job.area] : null
  const lines = [...STYLE_LINES, '']
  if (job.kind === 'title') {
    lines.push("Create a BACKGROUND illustration (scenery only) for the title screen of a children's kanji learning adventure game.", `Scene: ${config.title}`)
  } else {
    lines.push(
      `Create a BACKGROUND illustration (scenery only) for area ${job.area} of a children's kanji learning adventure game.`,
      `Scene: ${area.scene}`,
      `${job.kind === 'map' ? 'Map details' : 'Battle backdrop details'}: ${area[job.kind]}`,
    )
  }
  lines.push(...COMPOSITION[job.kind], '', ...COMMON_RULES)
  return lines.join('\n')
}

/** manifest の areas（マップと戦闘が そろった学年）と titleBg を ファイルに あわせた 新しい manifest を返す */
export function applyBackgrounds(manifest, config, exists) {
  const areas = { ...(manifest.areas ?? {}) }
  for (const k of Object.keys(config.areas)) {
    const mapBg = bgRel(`map-${k}`)
    const battleBg = bgRel(`battle-${k}`)
    if (exists(mapBg) && exists(battleBg)) areas[k] = { name: config.areas[k].name, mapBg, battleBg }
  }
  const sorted = Object.fromEntries(Object.entries(areas).sort(([a], [b]) => Number(a) - Number(b)))
  const next = { ...manifest }
  if (Object.keys(sorted).length) next.areas = sorted
  if (exists(bgRel('title'))) next.titleBg = bgRel('title')
  return next
}

/** 大きさを そろえて（はみ出しは けずる）WebP にする。maxBytes に おさまるまで 画質を さげる */
export async function processBackground(input, kind) {
  const { default: sharp } = await import('sharp')
  const k = KINDS[kind]
  const resized = await sharp(input).removeAlpha().resize({ width: k.width, height: k.height, fit: 'cover', position: 'centre' }).png().toBuffer()
  let out
  for (const quality of [82, 76, 70, 64, 58, 50]) {
    out = await sharp(resized).webp({ quality, effort: 6 }).toBuffer()
    if (out.length <= k.maxBytes) break
  }
  return out
}

// ---------- main ----------

export async function main(argv = process.argv.slice(2), env = process.env) {
  let opts
  let config
  let plan
  try {
    opts = parseArgs(argv, env)
    if (opts.help) {
      console.log(USAGE)
      return 0
    }
    config = validateConfig(JSON.parse(readFileSync(CONFIG, 'utf8')))
    plan = planJobs(config, { exists: (rel) => existsSync(join(ART, rel)), only: opts.only })
  } catch (e) {
    console.error(e.message)
    return 1
  }
  const { jobs, skipped } = plan
  console.log(`plan: ${jobs.length} API image(s); skip ${skipped.length} existing`)
  console.log(`model ${opts.model}, quality ${opts.quality}, concurrency ${opts.concurrency}`)
  const { refs, missing } = findStyleRefs()
  const refsWarning = missing.length ? `art-source/seiryu/ is missing: ${missing.join(', ')}` : null

  if (opts.dryRun) {
    const shownRefs = refs.length === STYLE_REFS ? refs : [1, 2, 3].map((n) => join(SEIRYU_DIR, `seiryu-${n}.png`))
    console.log(`style refs: ${shownRefs.map((p) => p.split(/[\\/]/).pop()).join(', ')}`)
    for (const j of jobs) {
      const k = KINDS[j.kind]
      console.log(`- ${j.id} (${j.kind}, ${k.request} -> ${k.width}x${k.height} WebP <= ${kb(k.maxBytes)}) -> public/art/${j.target}`)
      console.log(buildPrompt(j, config).replace(/^/gm, '    | '))
    }
    if (refsWarning) console.warn(`WARNING: ${refsWarning}`)
    console.log(`dry run: estimated ${jobs.length} API image(s); nothing was sent or written.`)
    return 0
  }

  const save = () => {
    const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'))
    const next = applyBackgrounds(manifest, config, (rel) => existsSync(join(ART, rel)))
    const text = formatManifest(next)
    if (text !== readFileSync(MANIFEST, 'utf8')) writeFileSync(MANIFEST, text, 'utf8')
  }
  if (jobs.length === 0) {
    save()
    console.log('nothing to do.')
    return 0
  }
  if (refsWarning) {
    console.error(`ERROR: ${refsWarning}`)
    return 1
  }
  const apiKey = env.OPENAI_API_KEY
  if (!apiKey) {
    console.error(MISSING_KEY_HELP)
    return 1
  }

  mkdirSync(join(ART, 'bg'), { recursive: true })
  save()
  const images = refs.map(readImage)
  const stats = { made: 0, failed: 0 }
  const usage = makeUsage()
  let aborted = null
  await runPool(jobs, opts.concurrency, async (j) => {
    if (aborted) return
    try {
      const res = await withRetry(
        () =>
          callImageEdit({
            apiKey,
            model: opts.model,
            quality: opts.quality,
            prompt: buildPrompt(j, config),
            images,
            size: KINDS[j.kind].request,
            background: 'opaque',
          }),
        { log: (m) => console.log(`${j.id}:${m}`) },
      )
      usage.add(res.usage)
      const out = join(ART, j.target)
      writeFileSync(out, await processBackground(res.png, j.kind))
      save()
      stats.made++
      const size = statSync(out).size
      const max = KINDS[j.kind].maxBytes
      console.log(`ok ${j.id} -> public/art/${j.target} (${kb(size)})${size > max ? `  WARNING: larger than ${kb(max)}` : ''}`)
    } catch (err) {
      stats.failed++
      const msg = String(err.message).split(apiKey).join('[key]')
      console.log(`x ${j.id}: ${err.status ? `HTTP ${err.status}: ` : ''}${msg}`)
      if (err.status === 401 || err.status === 403) aborted = `stopped: the API key was rejected (HTTP ${err.status})`
    }
  })
  if (aborted) console.error(aborted)
  console.log(`summary: made ${stats.made}, skipped ${skipped.length}, failed ${stats.failed}${usage.text()}`)
  return stats.failed > 0 || aborted ? 1 : 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then(
    (code) => process.exit(code),
    (err) => {
      console.error(err)
      process.exit(1)
    },
  )
}
