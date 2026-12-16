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
  ROOT,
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

// API・画像まわりは scripts/lib/image-api.mjs、manifest の形は scripts/lib/art-manifest.mjs（背景づくりと共有）
export { EDITS_URL, DEFAULT_MODEL, DEFAULT_QUALITY, QUALITIES, STYLE_REFS, callImageEdit, findStyleRefs, isTransient, withRetry } from './lib/image-api.mjs'
export { formatManifest } from './lib/art-manifest.mjs'

const DESCRIPTIONS = join(SOURCE, 'descriptions.json')
const EVOLUTIONS = join(SOURCE, 'evolutions.json')

export const REQUEST_SIZE = '1536x1024'
export const OUT_W = 600
export const OUT_H = 400
export const MARGIN = 12
export const WARN_BYTES = 120 * 1024
export const STYLE_ID = 'seiryu'

// ---------- pure helpers (tests import these) ----------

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
  --concurrency <n>   parallel API calls (default: 2)
  --from-prev         redraw the forms listed in art-source/evolutions.json "redo" (overwrites them):
                      each one is made from the PREVIOUS form's image plus that step's "change"`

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
    fromPrev: false,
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
      case '--from-prev':
        opts.fromPrev = true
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
      const base = {
        id: c.id,
        name: c.name,
        kind: c.kind,
        grade: c.grade,
        ...(c.rare ? { rare: true } : {}),
        ...(c.exclusiveTo ? { exclusiveTo: c.exclusiveTo } : {}),
        form,
        total,
        target,
      }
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

/**
 * --from-prev の予定。evolutions[id].redo にある form を、ひとつ前の form の絵から かきなおす（あるファイルも上書き）。
 * 順番は「全員の form 2 → 全員の form 3」なので、form 2 を かきなおしてから form 3 を つくる。
 */
export function planFromPrev(manifest, evolutions, { only = null, forms = null, limit = Infinity } = {}) {
  const creatures = manifest.creatures
  if (only) {
    const known = new Set(creatures.map((c) => c.id))
    const unknown = only.filter((id) => !known.has(id))
    if (unknown.length) throw new Error(`unknown id(s) in --only: ${unknown.join(', ')}`)
  }
  // seiryu も redo に かいた form だけは かきなおす（もとの絵は art-source/seiryu/original-forms/ に のこす）
  const picked = creatures.filter((c) => !c.variantOf && (!only || only.includes(c.id)))
  const jobs = []
  const skipped = []
  for (let form = 2; form <= 3; form++) {
    if (forms && !forms.includes(form)) continue
    for (const c of picked) {
      const evo = evolutions[c.id]
      const total = formCount(c)
      if (!evo || form > total || !(evo.redo ?? []).includes(form)) continue
      const change = evo.changes?.[form - 2]
      if (!change) throw new Error(`art-source/evolutions.json: ${c.id} has no change for form ${form}`)
      const base = {
        id: c.id,
        name: c.name,
        kind: c.kind,
        grade: c.grade,
        ...(c.rare ? { rare: true } : {}),
        ...(c.exclusiveTo ? { exclusiveTo: c.exclusiveTo } : {}),
        form,
        total,
        target: targetRel(c.id, form),
      }
      if (jobs.length >= limit) {
        skipped.push({ ...base, reason: 'limit' })
        continue
      }
      jobs.push({ ...base, mode: 'from-prev', prev: targetRel(c.id, form - 1), change })
    }
  }
  return { jobs, skipped, apiCount: jobs.length }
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
  if (c.rare || c.exclusiveTo)
    return `Role: a RARE wild monster of grade ${c.grade ?? '?'} of a kids' learning game, met only by lucky players: special, cool and a little majestic.`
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

/**
 * --from-prev: ひとつ前の すがたの絵を「だれか」の 手がかりに して、ほんとうに 育った（かわった）すがたを 新しく かく プロンプト。
 * パーツを たすだけでなく、からだの つくり・しせい・かお・シルエットが かわるように たのむ。
 */
export function buildFromPrevPrompt(c, description, form, total, change) {
  const facing = facingOf(c.kind)
  const final = form === total
  return [
    `The image shows the monster "${c.name}" at stage ${form - 1} of ${total}.`,
    'Use it ONLY as a reference for WHO this creature is (its species idea, main color palette, face character, signature markings) and for the art style.',
    `Draw a NEW illustration of this creature after it EVOLVES into ${stageWords(form, total)}.`,
    'This is a REAL transformation with a meaning, like a living thing growing up or rising in rank - NOT the same drawing with a few extra parts added.',
    `THE EVOLUTION (follow it exactly): ${change}.`,
    'Make the SILHOUETTE clearly different from the input, so that a child comparing two tiny thumbnails instantly says "it changed!":',
    '- the body proportions and body plan change as described (e.g. baby-like round body -> longer limbs and a mature build, crawling -> standing tall, small -> towering);',
    `- it is clearly bigger and heavier than the input and fills more of the picture (about ${final && form === 3 ? '40% more visual mass than stage 1' : '20% more visual mass than the input'});`,
    '- the head and face mature: sharper, more confident and fiercer features, smaller baby-like eyes (still a creature face, never a human face);',
    '- a new pose that changes the outline (rising up, rearing, standing tall, spreading wings, leaping), unless the evolution says otherwise;',
    '- the shape language becomes stronger (more angular, spiky or massive); colors may deepen a little, but the main colors stay recognizable;',
    final
      ? '- this is the FINAL form: it must look grand and majestic, clearly the ultimate, strongest version.'
      : '- this is a middle form: clearly grown up from the input, but not yet the grand final form.',
    'Do NOT trace the input outline or keep its pose; redraw the whole body from scratch.',
    `Keep: recognizably the same creature (same species idea, main colors, face character), facing ${facing}, and exactly the same art style, line weight, shading and level of detail as the input image.`,
    `Design (for reference): ${description}`,
    roleLine(c),
    '',
    ...COMMON_RULES(facing),
  ].join('\n')
}

/** API に送る画像（パス）を決める */
export function jobInputs(job, refs, generatedPath) {
  if (job.mode === 'copy') return [refs[job.form - 1]]
  if (job.mode === 'from-prev') return [generatedPath(job.prev)]
  if (job.mode === 'base') return [...refs]
  const own = generatedPath(targetRel(job.id, 1))
  return job.kind === 'starter' ? [own, refs[job.form - 1]] : [own]
}

export function promptFor(job, description) {
  if (job.mode === 'base') return buildBasePrompt(job, description, job.total)
  if (job.mode === 'evolve') return buildEvolvePrompt(job, description, job.form, job.total)
  if (job.mode === 'from-prev') return buildFromPrevPrompt(job, description, job.form, job.total, job.change)
  return null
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

/**
 * 進化する子は、まえの すがたほど 小さく おく（あとの すがたが「おおきく なった」と わかるように）。
 * 2だんかい: 0.84 → 1、3だんかい: 0.78 → 0.89 → 1（面積で だいたい +40% / +60%）。
 */
export const STAGE_SCALES = { 2: [0.84, 1], 3: [0.78, 0.89, 1] }
export const stageScale = (form, total) => STAGE_SCALES[total]?.[form - 1] ?? 1

/** 透明な余白を けずって 600x400 に おさめ、WebP にする。scale < 1 なら 小さくして 下まん中に おく */
export async function processImage(input, scale = 1) {
  const { default: sharp } = await import('sharp')
  const clear = { r: 0, g: 0, b: 0, alpha: 0 }
  let trimmed
  try {
    trimmed = await sharp(input).ensureAlpha().trim({ threshold: 10 }).png().toBuffer()
  } catch {
    trimmed = await sharp(input).ensureAlpha().png().toBuffer()
  }
  const boxW = Math.round((OUT_W - MARGIN * 2) * scale)
  const boxH = Math.round((OUT_H - MARGIN * 2) * scale)
  const left = Math.floor((OUT_W - boxW) / 2)
  const top = OUT_H - MARGIN - boxH
  return sharp(trimmed)
    .resize({ width: boxW, height: boxH, fit: 'contain', background: clear })
    .extend({ top, bottom: MARGIN, left, right: OUT_W - boxW - left, background: clear })
    .webp({ quality: 80, alphaQuality: 90, effort: 6 })
    .toBuffer()
}

// ---------- main ----------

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
    plan = opts.fromPrev
      ? planFromPrev(manifest, JSON.parse(readFileSync(EVOLUTIONS, 'utf8')), {
          only: opts.only,
          forms: opts.forms,
          limit: opts.limit,
        })
      : planJobs(manifest, {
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
  const needsRefs = jobs.some((j) => j.mode === 'copy' || j.mode === 'base' || (j.mode === 'evolve' && j.kind === 'starter'))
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
    console.error(MISSING_KEY_HELP)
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

  const stats = { made: 0, failed: 0, skipped: skipped.length }
  const usage = makeUsage()
  const failedBase = new Set()
  let aborted = null

  const work = async (j) => {
    if (aborted) return
    const label = `${j.id} form ${j.form}/${j.total}`
    if (j.mode === 'evolve' && failedBase.has(j.id)) {
      stats.failed++
      console.log(`x ${label}: skipped, form 1 failed`)
      return
    }
    if (j.mode === 'from-prev' && failedBase.has(j.id)) {
      stats.failed++
      console.log(`x ${label}: skipped, the previous form failed`)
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
          () => callImageEdit({ apiKey, model: opts.model, quality: opts.quality, prompt, images: inputs, size: REQUEST_SIZE }),
          { log: (m) => console.log(`${label}:${m}`) },
        )
        png = res.png
        usage.add(res.usage)
      }
      const webp = await processImage(png, stageScale(j.form, j.total))
      const out = join(ART, j.target)
      writeFileSync(out, webp)
      saveManifest(j.id, j.form, j.target)
      stats.made++
      const size = statSync(out).size
      console.log(`ok ${label} -> public/art/${j.target} (${kb(size)})${size > WARN_BYTES ? `  WARNING: larger than ${kb(WARN_BYTES)}` : ''}`)
    } catch (err) {
      stats.failed++
      if (j.mode === 'base' || j.mode === 'from-prev') failedBase.add(j.id)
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
  console.log(`summary: made ${stats.made}, skipped ${stats.skipped}, failed ${stats.failed}${usage.text()}`)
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
