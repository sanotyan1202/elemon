// OpenAI Image API（/v1/images/edits）と 画像まわりの 共通部品。
// generate-art.mjs（モンスター）と generate-backgrounds.mjs（背景）が つかう。
import { existsSync, readFileSync } from 'node:fs'
import { dirname, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
export const ART = join(ROOT, 'public', 'art')
export const MANIFEST = join(ART, 'art-manifest.json')
export const SOURCE = join(ROOT, 'art-source')
export const SEIRYU_DIR = join(SOURCE, 'seiryu')

export const EDITS_URL = 'https://api.openai.com/v1/images/edits'
export const DEFAULT_MODEL = 'gpt-image-2.5-sunburst'
export const DEFAULT_QUALITY = 'medium'
export const QUALITIES = ['low', 'medium', 'high', 'xhigh', 'max', 'auto']
export const STYLE_REFS = 3
const REF_EXTS = ['.png', '.jpg', '.jpeg', '.webp']
export const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }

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
export async function callImageEdit({
  apiKey,
  model,
  quality,
  prompt,
  images,
  size = '1536x1024',
  background = 'transparent',
  fetchImpl = fetch,
}) {
  const fd = new FormData()
  fd.append('model', model)
  fd.append('prompt', prompt)
  for (const img of images) fd.append('image[]', new Blob([img.data], { type: img.mime }), img.name)
  fd.append('size', size)
  fd.append('quality', quality)
  fd.append('background', background)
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

/** API に送る形 { data, name, mime } で 画像ファイルを よむ */
export const readImage = (p) => ({
  data: readFileSync(p),
  name: p.split(/[\\/]/).pop(),
  mime: MIME[extname(p).toLowerCase()] ?? 'image/png',
})

export const kb = (n) => `${Math.round(n / 1024)} KB`

/** items を concurrency 本ずつ じゅんばんに worker に わたす */
export async function runPool(items, concurrency, worker) {
  let next = 0
  const lanes = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++]
      await worker(item)
    }
  })
  await Promise.all(lanes)
}

/** usage を たしあげる入れもの */
export function makeUsage() {
  const u = { input: 0, output: 0, total: 0, seen: false }
  return {
    add(usage) {
      if (!usage) return
      u.seen = true
      u.input += usage.input_tokens ?? 0
      u.output += usage.output_tokens ?? 0
      u.total += usage.total_tokens ?? 0
    },
    text: () => (u.seen ? `; usage tokens: input ${u.input}, output ${u.output}, total ${u.total}` : ''),
  }
}

export const MISSING_KEY_HELP =
  'ERROR: OPENAI_API_KEY is not set.\n' +
  '  PowerShell (this window only):  $env:OPENAI_API_KEY = "sk-..."\n' +
  '  PowerShell (permanently):       setx OPENAI_API_KEY "sk-..."   (then open a new window)\n' +
  '  Create a key at https://platform.openai.com/api-keys'
