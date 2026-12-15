// OpenAI Image API で、モンスターの絵を まとめて つくる。
//
//   npm run generate-art -- --only g1-01 --dry-run   … 予定だけ表示（通信も書き込みもしない）
//   npm run generate-art -- --only g1-01             … g1-01 の3だんかいを つくる
//   npm run generate-art                             … たりない絵を ぜんぶ つくる
//
// 絵のスタイルは art-source/seiryu/seiryu-1..3.(png|jpg|webp)（青竜の3だんかい）で決める。
// 青竜じたいは その3まいを そのまま つかう（できているファイルは つくらない）。
// 敵・ボスは、manifest の forms の数（1〜3）だけ つくる。
// 出力は public/art/generated/<id>-<form>.webp。すでにあるファイルは つくらない（けせば つくりなおす）。
// 1まい できるたびに public/art/art-manifest.json の forms を書きかえる（とちゅうで止めても続きから）。
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, extname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const ART = join(ROOT, 'public', 'art')
const MANIFEST = join(ART, 'art-manifest.json')
const SOURCE = join(ROOT, 'art-source')
const SEIRYU_DIR = join(SOURCE, 'seiryu')
const DESCRIPTIONS = join(SOURCE, 'descriptions.json')

export const EDITS_URL = 'https://api.openai.com/v1/images/edits'
export const DEFAULT_MODEL = 'gpt-image-2.5-sunburst'
export const DEFAULT_QUALITY = 'medium'
export const QUALITIES = ['low', 'medium', 'high', 'xhigh', 'max', 'auto']
export const REQUEST_SIZE = '1536x1024'
export const OUT_W = 600
export const OUT_H = 400
export const MARGIN = 12
export const WARN_BYTES = 120 * 1024
export const STYLE_ID = 'seiryu'
const REF_EXTS = ['.png', '.jpg', '.jpeg', '.webp']
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }

// ---------- pure helpers (tests import these) ----------

export const STYLE_REFS = 3
/** その子のすがたの数 = manifest の forms の数（最初の3匹は3つ、ほかは1〜3つ） */
export const formCount = (c) => c.forms.length
export const targetRel = (id, form) => `generated/${id}-${form}.webp`
export const facingOf = (kind) => (kind === 'starter' ? 'RIGHT' : 'LEFT')

const USAGE = `usage: npm run generate-art -- [options]
  --only <ids>        only these creature ids (comma-separated, e.g. g1-01,g1-boss)
  --forms <list>      only these forms (e.g. 1 or 1,2,3)
  --limit <n>         make at most n images with the API (seiryu copies are free and not counted)
  --dry-run           print the plan and prompts; no network, no file writes
  --model <name>      image model (default: env IMAGE_MODEL or ${DEFAULT_MODEL})
  --quality <q>       ${QUALITIES.join('|')} (default: ${DEFAULT_QUALITY})
  --concurrency <n>   parallel API calls (default: 2)`

/** CLI 引数を読む。まちがいは Error を投げる */
export function parseArgs(argv, env = {}) {
  const opts = {
    only: null,
    forms: null,
    limit: Infinity,
    dryRun: false,
    model: env.IMAGE_MODEL || DEFAULT_MODEL,
    quality: DEFAULT_QUALITY,
    concurrency: 2,
    help: false,
  }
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
  const posInt = (v, name) => {
    const n = Number(v)
    if (!Number.isInteger(n) || n < 1) throw new Error(`${name} must be a positive integer (got "${v}")`)
    return n
  }
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    switch (a) {
      case '--only':
        opts.only = value(i, a).split(',').map((s) => s.trim()).filter(Boolean)
        i++
        break
      case '--forms':
        opts.forms = value(i, a).split(',').map((s) => posInt(s.trim(), '--forms'))
        i++
        break
      case '--limit': {
        const n = Number(value(i, a))
        if (!Number.isInteger(n) || n < 0) throw new Error(`--limit must be 0 or more`)
        opts.limit = n
        i++
        break
      }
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
      case '--concurrency':
        opts.concurrency = posInt(value(i, a), '--concurrency')
        i++
        break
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

/**
 * 作る予定を立てる。順番は「全員の form 1 → 全員の form 2 → …」（manifest の順）。
 * mode: copy = seiryu の参照画像を変換するだけ / base = form 1 を新しく描く / evolve = form 1 から進化させる
 * exists(rel) は public/art/ からの相対パスで、ファイルがあるか答える。
 */
export function planJobs(manifest, { exists, only = null, forms = null, limit = Infinity }) {
  const creatures = manifest.creatures
  if (only) {
    const known = new Set(creatures.map((c) => c.id))
    const unknown = only.filter((id) => !known.has(id))
    if (unknown.length) throw new Error(`unknown id(s) in --only: ${unknown.join(', ')}`)
  }
  // いろちがい（variantOf）は AI では つくらない（npm run shiny）
  const picked = creatures.filter((c) => !c.variantOf && (!only || only.includes(c.id)))
  const maxForm = Math.max(0, ...picked.map((c) => formCount(c)))
  const jobs = []
  const skipped = []
  const plannedBase = new Set()
  let apiCount = 0
  for (let form = 1; form <= maxForm; form++) {
    if (forms && !forms.includes(form)) continue
    for (const c of picked) {
      const total = formCount(c)
      if (form > total) continue
      const target = targetRel(c.id, form)
      const base = { id: c.id, name: c.name, kind: c.kind, grade: c.grade, form, total, target }
      if (exists(target)) {
        skipped.push({ ...base, reason: 'exists' })
        continue
      }
      let mode
      if (c.id === STYLE_ID) mode = 'copy'
      else if (form === 1) mode = 'base'
      else mode = 'evolve'
      if (mode === 'evolve' && !exists(targetRel(c.id, 1)) && !plannedBase.has(c.id)) {
        skipped.push({ ...base, reason: 'no-base' })
        continue
      }
      if (mode !== 'copy') {
        if (apiCount >= limit) {
          skipped.push({ ...base, reason: 'limit' })
          continue
        }
        apiCount++
      }
      if (mode === 'base') plannedBase.add(c.id)
      jobs.push({ ...base, mode })
    }
  }
  return { jobs, skipped, apiCount }
}

const COMMON_RULES = (facing) => [
  `Full body, side view, facing ${facing} (head and body turned toward the ${facing.toLowerCase()} edge of the image).`,
  'Transparent background: no scenery, no ground, no cast-shadow box, no frame, no border.',
  'Centered, with a small empty margin around the character; nothing cut off.',
  'No text, no letters, no numbers, no signature, no logo, no watermark anywhere in the image.',
  'Child-friendly for elementary school kids: cool and powerful, not scary, no blood or gore.',
  'Face: a CREATURE face, not a human or anime-character face. No large sparkly anime eyes, no human-style eyelashes or eyebrows, no blushing cheeks, no human mouth or smile; use animal/monster-like eyes (e.g. slit pupils, glowing or simple bead eyes, brow ridges) and a beast-like mouth or beak, like the reference dragon.',
  'Original design that does not resemble any character from existing games, anime or other franchises.',
]

const roleLine = (c) => {
  if (c.kind === 'starter') return 'Role: a partner monster the player starts with (heroic and friendly).'
  if (c.kind === 'boss') return `Role: the boss of grade ${c.grade} of a kids' learning game: big, imposing presence, but still not scary.`
  return `Role: a wild monster of grade ${c.grade ?? '?'} of a kids' learning game.`
}

/** form 1（新しいキャラ）の プロンプト */
export function buildBasePrompt(c, description, total) {
  const facing = facingOf(c.kind)
  const stage =
    total === 1
      ? 'This creature has only 1 stage (it does not evolve): draw it as a complete, fully realized character.'
      : `This is stage 1 of ${total}: its smallest, youngest form${c.kind === 'boss' ? ' (already strong-looking, as befits a boss)' : ''}.`
  return [
    `The reference images show ONE existing character (a blue dragon) at its ${STYLE_REFS} growth stages, from smallest to strongest.`,
    'Use them ONLY to learn the ART STYLE: line weight, shading, coloring approach and level of detail.',
    'Do NOT draw that character and do not copy its species, body shape, colors or features.',
    '',
    "Create a NEW, ORIGINAL monster character for a children's kanji learning game.",
    `Name (for reference only; do not write it in the image): ${c.name}`,
    `Design: ${description}`,
    roleLine(c),
    stage,
    '',
    ...COMMON_RULES(facing),
  ].join('\n')
}

const stageWords = (form, total) =>
  form === total ? `stage ${form} of ${total}: its final, strongest form` : `stage ${form} of ${total}: grown up and stronger than stage ${form - 1}`

/** form 2..N（進化）の プロンプト */
export function buildEvolvePrompt(c, description, form, total) {
  const facing = facingOf(c.kind)
  const lines = [
    `The first image is the monster "${c.name}" at stage 1 of ${total} (its smallest form).`,
    `Draw the SAME character evolved to ${stageWords(form, total)}.`,
    'Make it bigger, more powerful and with more elaborate details (armor, horns, wings, aura, patterns) that fit the design,',
    'while keeping it clearly the same identity: same species, same main colors, same signature features.',
    `Design: ${description}`,
    roleLine(c),
    'Keep exactly the same art style as the first image.',
  ]
  if (c.kind === 'starter') {
    lines.push(
      `The second image shows a DIFFERENT character at the same growth stage (${form} of ${STYLE_REFS}).`,
      `Use it ONLY as a guide for how grown-up, powerful and detailed stage ${form} should look. Do not copy its species, shape or colors.`,
    )
  }
  lines.push('', ...COMMON_RULES(facing))
  return lines.join('\n')
}

/** API に送る画像（パス）を決める */
export function jobInputs(job, refs, generatedPath) {
  if (job.mode === 'copy') return [refs[job.form - 1]]
  if (job.mode === 'base') return [...refs]
  const own = generatedPath(targetRel(job.id, 1))
  return job.kind === 'starter' ? [own, refs[job.form - 1]] : [own]
}

export function promptFor(job, description) {
  if (job.mode === 'base') return buildBasePrompt(job, description, job.total)
  if (job.mode === 'evolve') return buildEvolvePrompt(job, description, job.form, job.total)
  return null
}

const manifestLine = (c) => {
  const parts = [`"id": ${JSON.stringify(c.id)}`, `"name": ${JSON.stringify(c.name)}`, `"kind": ${JSON.stringify(c.kind)}`]
  if (c.grade !== undefined) parts.push(`"grade": ${c.grade}`)
  if (c.variantOf !== undefined) parts.push(`"variantOf": ${JSON.stringify(c.variantOf)}`)
  parts.push(`"forms": [${c.forms.map((f) => JSON.stringify(f)).join(', ')}]`)
  if (c.description !== undefined) parts.push(`"description": ${JSON.stringify(c.description)}`)
  return `    { ${parts.join(', ')} }`
}

/** manifest を「1行に1ぴき」の形で文字列にする */
export function formatManifest(m) {
  const fb = m.fallbackEnemy
  return `{\n  "creatures": [\n${m.creatures.map(manifestLine).join(',\n')}\n  ],\n  "fallbackEnemy": { "file": ${JSON.stringify(fb.file)}, "name": ${JSON.stringify(fb.name)} }\n}\n`
}

/** id の form を rel に向けた 新しい manifest を返す（元は変えない） */
export function updateManifestForm(m, id, form, rel) {
  const idx = m.creatures.findIndex((c) => c.id === id)
  if (idx < 0) throw new Error(`unknown creature id: ${id}`)
  const c = m.creatures[idx]
  if (form < 1 || form > c.forms.length) throw new Error(`${id} has no form ${form}`)
  const forms = c.forms.slice()
  forms[form - 1] = rel
  const creatures = m.creatures.slice()
  creatures[idx] = { ...c, forms }
  return { ...m, creatures }
}

export const isTransient = (err) => err.status === undefined || err.status === 429 || err.status >= 500

/** 429/5xx/通信エラーは まって やりなおす（最大 retries 回） */
export async function withRetry(fn, { retries = 3, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), log = () => {} } = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn()
    } catch (err) {
      if (attempt >= retries || !isTransient(err)) throw err
      const after = Number(err.retryAfter)
      const ms = Number.isFinite(after) && after > 0 ? after * 1000 : 2000 * 2 ** attempt
      log(`  retry ${attempt + 1}/${retries} in ${Math.round(ms / 1000)}s (${err.status ?? 'network'}: ${err.message})`)
      await sleep(ms)
    }
  }
}

/** POST /v1/images/edits。images は { data, name, mime } */
export async function callImageEdit({ apiKey, model, quality, prompt, images, fetchImpl = fetch }) {
  const fd = new FormData()
  fd.append('model', model)
  fd.append('prompt', prompt)
  for (const img of images) fd.append('image[]', new Blob([img.data], { type: img.mime }), img.name)
  fd.append('size', REQUEST_SIZE)
  fd.append('quality', quality)
  fd.append('background', 'transparent')
  fd.append('output_format', 'png')
  fd.append('n', '1')
  // Content-Type は FormData が boundary つきで つける
  const res = await fetchImpl(EDITS_URL, { method: 'POST', headers: { Authorization: `Bearer ${apiKey}` }, body: fd })
  const text = await res.text()
  let json = null
  try {
    json = JSON.parse(text)
  } catch {
    json = null
  }
  if (!res.ok) {
    const raw = json?.error?.message ?? text.slice(0, 300)
    const err = new Error(String(raw).split(apiKey).join('[key]'))
    err.status = res.status
    err.retryAfter = res.headers?.get?.('retry-after') ?? null
    throw err
  }
  const b64 = json?.data?.[0]?.b64_json
  if (!b64) {
    const err = new Error('the response had no image (data[0].b64_json)')
    err.status = 502
    throw err
  }
  return { png: Buffer.from(b64, 'base64'), usage: json.usage ?? null }
}

/** 透明な余白を けずって 600x400 に おさめ、WebP にする */
export async function processImage(input) {
  const { default: sharp } = await import('sharp')
  const clear = { r: 0, g: 0, b: 0, alpha: 0 }
  let trimmed
  try {
    trimmed = await sharp(input).ensureAlpha().trim({ threshold: 10 }).png().toBuffer()
  } catch {
    trimmed = await sharp(input).ensureAlpha().png().toBuffer()
  }
  return sharp(trimmed)
    .resize({ width: OUT_W - MARGIN * 2, height: OUT_H - MARGIN * 2, fit: 'contain', background: clear })
    .extend({ top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN, background: clear })
    .webp({ quality: 80, alphaQuality: 90, effort: 6 })
    .toBuffer()
}

/** art-source/seiryu/seiryu-1..3 を さがす */
export function findStyleRefs(dir = SEIRYU_DIR) {
  const refs = []
  const missing = []
  for (let n = 1; n <= STYLE_REFS; n++) {
    const hit = REF_EXTS.map((e) => join(dir, `seiryu-${n}${e}`)).find((p) => existsSync(p))
    if (hit) refs.push(hit)
    else missing.push(`seiryu-${n}.png (or .jpg/.webp)`)
  }
  return { refs, missing }
}

// ---------- main ----------

const kb = (n) => `${Math.round(n / 1024)} KB`

async function runPool(items, concurrency, worker) {
  let next = 0
  const lanes = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++]
      await worker(item)
    }
  })
  await Promise.all(lanes)
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  let opts
  try {
    opts = parseArgs(argv, env)
  } catch (e) {
    console.error(e.message)
    return 1
  }
  if (opts.help) {
    console.log(USAGE)
    return 0
  }
  let manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'))
  const descriptions = JSON.parse(readFileSync(DESCRIPTIONS, 'utf8'))
  let plan
  try {
    plan = planJobs(manifest, {
      exists: (rel) => existsSync(join(ART, rel)),
      only: opts.only,
      forms: opts.forms,
      limit: opts.limit,
    })
  } catch (e) {
    console.error(e.message)
    return 1
  }
  const { jobs, skipped, apiCount } = plan
  const copies = jobs.length - apiCount
  const noDesc = [...new Set(jobs.filter((j) => j.mode !== 'copy' && !descriptions[j.id]).map((j) => j.id))]
  if (noDesc.length) {
    console.error(`missing descriptions in art-source/descriptions.json for: ${noDesc.join(', ')}`)
    return 1
  }
  const { refs, missing } = findStyleRefs()
  const needsRefs = jobs.some((j) => j.mode === 'copy' || j.mode === 'base' || j.kind === 'starter')
  const refsWarning =
    needsRefs && missing.length
      ? `art-source/seiryu/ is missing: ${missing.join(', ')}\n  Put the ${STYLE_REFS} seiryu reference images there (stage 1 = smallest … ${STYLE_REFS} = strongest).`
      : null

  const count = (reason) => skipped.filter((s) => s.reason === reason).length
  console.log(
    `plan: ${apiCount} API image(s) + ${copies} seiryu copy(ies) = ${jobs.length} image(s); ` +
      `skip ${count('exists')} existing, ${count('no-base')} without form 1, ${count('limit')} over --limit`,
  )
  console.log(`model ${opts.model}, quality ${opts.quality}, size ${REQUEST_SIZE} -> ${OUT_W}x${OUT_H} WebP, concurrency ${opts.concurrency}`)

  if (opts.dryRun) {
    const fakeRefs = refs.length === STYLE_REFS ? refs : [1, 2, 3].map((n) => join(SEIRYU_DIR, `seiryu-${n}.png`))
    const rel = (p) => p.slice(ROOT.length + 1).replace(/\\/g, '/')
    const showAll = apiCount <= 12
    const shown = new Set()
    for (const j of jobs) {
      const inputs = jobInputs(j, fakeRefs, (r) => join(ART, r)).map(rel)
      console.log(`- [${j.mode}] ${j.id} form ${j.form}/${j.total} -> public/art/${j.target}  inputs: ${inputs.join(', ')}`)
      const key = `${j.mode}:${j.kind}`
      if (j.mode !== 'copy' && (showAll || !shown.has(key))) {
        shown.add(key)
        console.log(promptFor(j, descriptions[j.id]).replace(/^/gm, '    | '))
      }
    }
    if (!showAll) console.log('(only one example prompt per kind is shown; use --only <ids> to see every prompt)')
    for (const s of skipped.filter((s) => s.reason === 'no-base')) {
      console.log(`! ${s.id} form ${s.form}: skipped because ${targetRel(s.id, 1)} does not exist (run form 1 first)`)
    }
    if (refsWarning) console.warn(`WARNING: ${refsWarning}`)
    console.log(`dry run: estimated ${apiCount} API image(s) and ${copies} copy(ies); nothing was sent or written.`)
    return 0
  }

  if (jobs.length === 0) {
    console.log('nothing to do.')
    return 0
  }
  if (refsWarning) {
    console.error(`ERROR: ${refsWarning}`)
    return 1
  }
  const apiKey = env.OPENAI_API_KEY
  if (apiCount > 0 && !apiKey) {
    console.error(
      'ERROR: OPENAI_API_KEY is not set.\n' +
        '  PowerShell (this window only):  $env:OPENAI_API_KEY = "sk-..."\n' +
        '  PowerShell (permanently):       setx OPENAI_API_KEY "sk-..."   (then open a new window)\n' +
        '  Create a key at https://platform.openai.com/api-keys',
    )
    return 1
  }

  mkdirSync(join(ART, 'generated'), { recursive: true })
  const saveManifest = (id, form, relPath) => {
    manifest = updateManifestForm(manifest, id, form, relPath)
    writeFileSync(MANIFEST, formatManifest(manifest), 'utf8')
  }
  // すでにある generated ファイルは manifest が それを さすように そろえる
  for (const s of skipped.filter((s) => s.reason === 'exists')) {
    const c = manifest.creatures.find((x) => x.id === s.id)
    if (c && c.forms[s.form - 1] !== s.target) saveManifest(s.id, s.form, s.target)
  }

  const stats = { made: 0, failed: 0, skipped: skipped.length, tokens: { input: 0, output: 0, total: 0 }, sawUsage: false }
  const failedBase = new Set()
  let aborted = null
  const readImage = (p) => ({ data: readFileSync(p), name: p.split(/[\\/]/).pop(), mime: MIME[extname(p).toLowerCase()] ?? 'image/png' })

  const work = async (j) => {
    if (aborted) return
    const label = `${j.id} form ${j.form}/${j.total}`
    if (j.mode === 'evolve' && failedBase.has(j.id)) {
      stats.failed++
      console.log(`x ${label}: skipped, form 1 failed`)
      return
    }
    try {
      let png
      if (j.mode === 'copy') {
        png = readFileSync(refs[j.form - 1])
      } else {
        const inputs = jobInputs(j, refs, (r) => join(ART, r)).map(readImage)
        const prompt = promptFor(j, descriptions[j.id])
        const res = await withRetry(
          () => callImageEdit({ apiKey, model: opts.model, quality: opts.quality, prompt, images: inputs }),
          { log: (m) => console.log(`${label}:${m}`) },
        )
        png = res.png
        if (res.usage) {
          stats.sawUsage = true
          stats.tokens.input += res.usage.input_tokens ?? 0
          stats.tokens.output += res.usage.output_tokens ?? 0
          stats.tokens.total += res.usage.total_tokens ?? 0
        }
      }
      const webp = await processImage(png)
      const out = join(ART, j.target)
      writeFileSync(out, webp)
      saveManifest(j.id, j.form, j.target)
      stats.made++
      const size = statSync(out).size
      console.log(`ok ${label} -> public/art/${j.target} (${kb(size)})${size > WARN_BYTES ? `  WARNING: larger than ${kb(WARN_BYTES)}` : ''}`)
    } catch (err) {
      stats.failed++
      if (j.mode === 'base') failedBase.add(j.id)
      const msg = apiKey ? String(err.message).split(apiKey).join('[key]') : String(err.message)
      console.log(`x ${label}: ${err.status ? `HTTP ${err.status}: ` : ''}${msg}`)
      if (err.status === 401 || err.status === 403) aborted = `stopped: the API key was rejected (HTTP ${err.status})`
    }
  }

  // form ごとに じゅんばんに（form 1 が ぜんぶ おわってから form 2 …）
  const formsInPlan = [...new Set(jobs.map((j) => j.form))].sort((a, b) => a - b)
  for (const f of formsInPlan) {
    if (aborted) break
    await runPool(
      jobs.filter((j) => j.form === f),
      opts.concurrency,
      work,
    )
  }
  if (aborted) console.error(aborted)
  const t = stats.tokens
  console.log(
    `summary: made ${stats.made}, skipped ${stats.skipped}, failed ${stats.failed}` +
      (stats.sawUsage ? `; usage tokens: input ${t.input}, output ${t.output}, total ${t.total}` : ''),
  )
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
