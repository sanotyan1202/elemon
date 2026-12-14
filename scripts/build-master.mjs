// Build data/source/kanji-master.json (the 1,026 elementary-school kanji) from public documents.
//   node scripts/build-master.mjs [--kanjivg <dir>] [--kanjidic2 <kanjidic2.xml>]
//
// Sources (PDF text layer only, via pdfjs-dist; the PDFs are treated as untrusted data):
//   - MEXT 「音訓の小・中・高等学校段階別割り振り表」(平成29年3月): grade of every kanji
//     (the number to the right of the kanji = 学年別漢字配当表, 平成29年告示) and which readings
//     are taught in elementary school (○ in the 小学校 column).
//   - 「常用漢字表」(平成22年内閣告示, 文化庁): example words, used only to find the okurigana
//     boundary of kun readings (the 割り振り表 writes "あがる"; the example "上がる" gives "あ.がる").
// The 学年別漢字配当表 itself (別表 in 小学校学習指導要領) is an image without a text layer, so the
// grades come from the 割り振り表 and are verified by the per-grade counts 80/160/200/202/193/191.
// Stroke counts: number of <path id="kvg:XXXXX-sN"> elements in KanjiVG (same as build-strokes.mjs).
// --kanjidic2: optional cross-check of grades against KANJIDIC2 (differences are printed, MEXT wins).
// The PDFs are not in git: download them into .cache/mext/ (URLs and SHA-256 in data/source/SOURCES.md);
// the build checks the SHA-256 of each file before reading it.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'

const SOURCE_DIR = '.cache/mext'
const ONKUN_PDF = {
  file: 'mext-onkun-warifuri-h29.pdf',
  sha256: '0bc189982a50122f1e35dd6a751bfdff0ec5a0ad67e99eda916d012f859a5ae4',
}
const JOYO_PDF = {
  file: 'bunka-joyo-kanjihyo-2010.pdf',
  sha256: 'd9f28aeb4ce8250dbde07de20ac66cca71805ba09d94e4942c752dffa84d8d42',
}
const OUT = 'data/source/kanji-master.json'
const GRADE_COUNTS = [80, 160, 200, 202, 193, 191]

// Explicit overrides. These grade-4 prefecture kanji have no 「小」 reading in the 割り振り表 (their
// only 音訓 are 中学校: 媛 エン, 岐 キ, 滋 ジ, 阪 ハン). Elementary pupils learn them only in the
// prefecture names of 付表2 (愛媛 えひめ, 岐阜 ぎふ, 滋賀 しが, 大阪 おおさか), so the per-kanji part of
// those names is used as the reading. Any other kanji without a 「小」 reading fails the build.
const PREFECTURE_READINGS = {
  媛: ['ひめ'],
  岐: ['ぎ'],
  滋: ['し'],
  阪: ['さか'],
}

const require = createRequire(import.meta.url)
const pdfjsRoot = dirname(require.resolve('pdfjs-dist/package.json'))
const pdfjs = await import(pathToFileURL(join(pdfjsRoot, 'legacy/build/pdf.mjs')).href)

const KATA = /^[ァ-ヶ]+$/
const HIRA = /^[ぁ-ゖ]+$/
const toHira = (s) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
// PDFs sometimes encode kanji as CJK compatibility ideographs or Kangxi radicals; NFKC maps them back.
const norm = (s) => s.normalize('NFKC').trim()
// One CJK unified ideograph, including the supplementary planes (常用漢字表 has 𠮟 U+20B9F).
const isKanji = (s) => /^[一-鿿\u{20000}-\u{3134f}]$/u.test(s)
const first = (s) => [...s][0] ?? ''

function loadSource({ file, sha256 }) {
  const path = join(SOURCE_DIR, file)
  if (!existsSync(path)) throw new Error(`${path} not found: download it (see data/source/SOURCES.md)`)
  const data = readFileSync(path)
  const hash = createHash('sha256').update(data).digest('hex')
  if (hash !== sha256) throw new Error(`${path}: SHA-256 ${hash} does not match ${sha256} (see data/source/SOURCES.md)`)
  return new Uint8Array(data)
}

async function readPages(source) {
  const dir = (p) => pathToFileURL(join(pdfjsRoot, p)).href + '/'
  const task = pdfjs.getDocument({
    data: loadSource(source),
    isEvalSupported: false,
    cMapUrl: dir('cmaps'),
    cMapPacked: true,
    standardFontDataUrl: dir('standard_fonts'),
    verbosity: 0,
  })
  const doc = await task.promise
  const pages = []
  for (let p = 1; p <= doc.numPages; p++) {
    const tc = await (await doc.getPage(p)).getTextContent()
    pages.push(
      tc.items
        .filter((it) => it.str.trim() !== '')
        .map((it) => ({ x: it.transform[4], y: it.transform[5], h: it.height, s: it.str })),
    )
  }
  await task.destroy()
  return pages
}

// Group items into rows (same baseline), top to bottom.
function rows(items) {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x)
  const out = []
  for (const it of sorted) {
    const last = out[out.length - 1]
    if (last && Math.abs(last.y - it.y) < 1.5) last.items.push(it)
    else out.push({ y: it.y, items: [it] })
  }
  return out
}

// ---- 割り振り表 -------------------------------------------------------------
// Each page has three column groups; each group has a header 小学校 / 中学校 / 高等学校 and the
// columns: kanji, grade number, reading, then ○ under one of the three school levels.
// joyo (from parseJoyo, same order as this table) is used only to recover a kanji whose glyph has
// no text in the PDF (𠮟 is drawn as an image): a continuation row whose reading does not belong
// to the current kanji but to the next kanji of the 常用漢字表 starts that kanji.
export function parseOnkun(pages, joyo) {
  const entries = new Map() // char -> { grade, readings: [{ kana, level }] }
  const order = []
  let cur = null
  const problems = []
  const recovered = []
  const joyoOrder = [...joyo.keys()]
  const start = (ch, pi) => {
    cur = { char: ch, grade: null, readings: [] }
    if (entries.has(ch)) problems.push(`page ${pi + 1}: duplicate kanji ${ch}`)
    entries.set(ch, cur)
    order.push(ch)
  }
  for (const [pi, items] of pages.entries()) {
    const heads = items.filter((it) => it.s.trim() === '小学校').map((it) => it.x).sort((a, b) => a - b)
    if (heads.length === 0) continue
    if (items.some((it) => /^付表/.test(it.s.trim()))) break
    const levelX = ['小学校', '中学校', '高等学校'].map((name) =>
      items.filter((it) => it.s.trim() === name).map((it) => it.x + it.s.trim().length * 4.5).sort((a, b) => a - b),
    )
    const headY = Math.min(...items.filter((it) => it.s.trim() === '小学校').map((it) => it.y))
    for (let g = 0; g < heads.length; g++) {
      const left = heads[g] - 120
      const right = g + 1 < heads.length ? heads[g + 1] - 120 : Infinity
      // y < 50: page number in the footer
      const own = items.filter((it) => it.x >= left && it.x < right && it.y < headY - 1 && it.y > 50)
      for (const row of rows(own)) {
        let kanji = null
        let grade = null
        let reading = null
        let level = null
        for (const it of row.items) {
          const s = norm(it.s)
          const dx = it.x - left
          if (dx < 20 && isKanji(s)) {
            kanji = s
          } else if (dx >= 20 && dx < 40 && /^[1-6]$/.test(s)) {
            grade = Number(s)
          } else if (dx >= 40 && dx < 80) {
            if (reading !== null) problems.push(`page ${pi + 1}: two readings on one row: ${reading} / ${s}`)
            reading = s
          } else if (s === '○' || s === '〇') {
            const d = levelX.map((xs) => Math.abs((xs[g] ?? Infinity) - it.x))
            level = d.indexOf(Math.min(...d))
          } else {
            problems.push(`page ${pi + 1}: unexpected item "${s}" at x=${it.x.toFixed(1)}`)
          }
        }
        if (kanji !== null) start(kanji, pi)
        else if (cur && reading !== null && !joyo.get(cur.char)?.has(reading)) {
          const next = joyoOrder[joyoOrder.indexOf(cur.char) + 1]
          if (next && !entries.has(next) && joyo.get(next).has(reading)) {
            start(next, pi)
            recovered.push(next)
          }
        }
        if (grade !== null) {
          if (!cur) problems.push(`page ${pi + 1}: grade ${grade} without kanji`)
          else cur.grade = grade
        }
        if (reading === null) {
          if (level !== null) problems.push(`page ${pi + 1}: ○ without reading`)
          continue
        }
        if (!cur) {
          problems.push(`page ${pi + 1}: reading ${reading} without kanji`)
          continue
        }
        if (!KATA.test(reading) && !HIRA.test(reading)) problems.push(`${cur.char}: unexpected reading "${reading}"`)
        if (level === null) problems.push(`${cur.char}: reading ${reading} without ○`)
        cur.readings.push({ kana: reading, level })
      }
    }
  }
  return { entries, order, problems, recovered }
}

// ---- 常用漢字表 -------------------------------------------------------------
// Rows: kanji (large), reading at ~x+68, example words at ~x+142 (comma separated).
export function parseJoyo(pages) {
  const map = new Map() // char -> Map(reading -> examples[])
  // Table rows use an 18pt kanji; the preface uses other sizes (e.g. 26pt sample glyphs).
  const isHead = (it) => it.h > 17 && it.h < 19
  for (const items of pages) {
    const big = items.filter((it) => isHead(it) && isKanji(first(norm(it.s))))
    if (big.length === 0) continue
    const base = Math.min(...big.map((it) => it.x))
    let cur = null
    for (const row of rows(items)) {
      const k = row.items.find((it) => isHead(it) && Math.abs(it.x - base) < 5)
      if (k) {
        const ch = first(norm(k.s))
        if (isKanji(ch)) {
          cur = map.get(ch) ?? new Map()
          map.set(ch, cur)
        }
      }
      if (!cur) continue
      // The first reading usually has its own item; after an old form like "（屆）" it is merged
      // into the same (large) item: "（屆） とどける".
      let reading = null
      for (const it of row.items) {
        const s = norm(it.s)
        if (it.h < 15 && it.x - base > 55 && it.x - base < 95 && (HIRA.test(s) || KATA.test(s))) reading = s
        const merged = /^[（(].[）)]\s*([ぁ-ゖァ-ヶ]+)$/u.exec(s)
        if (isHead(it) && merged) reading = merged[1]
      }
      const ex = row.items.find((it) => it.h < 15 && it.x - base > 130 && it.x - base < 160)
      if (reading) cur.set(reading, ex ? norm(ex.s).split(/[，,、]/).map((e) => e.trim()) : [])
    }
  }
  return { map }
}

// "あがる" + examples ["上がる", "上がり"] for 上 -> "あ.がる"
export function splitOkurigana(char, reading, examples) {
  for (const ex of examples) {
    let i = ex.indexOf(char)
    while (i >= 0) {
      const tail = /^[ぁ-ゖ]+/.exec(ex.slice(i + 1))?.[0] ?? ''
      for (let n = tail.length; n > 0; n--) {
        const oku = tail.slice(0, n)
        if (reading.length > n && reading.endsWith(oku)) return `${reading.slice(0, -n)}.${oku}`
      }
      i = ex.indexOf(char, i + 1)
    }
  }
  // Inflected examples only (苦り切る for にがる, 舌足らず for たる): the okurigana is the verb
  // ending, i.e. the last kana, when the example continues with a kana of the same row (り/ら ~ る).
  const last = reading.slice(-1)
  if (!'うくぐすつぬぶむる'.includes(last)) return reading
  for (const ex of examples) {
    const i = ex.indexOf(char)
    const next = i >= 0 ? ex[i + 1] : undefined
    if (reading.length > 1 && next && kanaRow(next) !== null && kanaRow(next) === kanaRow(last)) {
      return `${reading.slice(0, -1)}.${last}`
    }
  }
  return reading
}

const ROWS = ['あいうえお', 'かきくけこ', 'がぎぐげご', 'さしすせそ', 'ざじずぜぞ', 'たちつてと', 'だぢづでど',
  'なにぬねの', 'はひふへほ', 'ばびぶべぼ', 'ぱぴぷぺぽ', 'まみむめも', 'らりるれろ', 'わゐゑを']
function kanaRow(c) {
  const r = ROWS.findIndex((row) => row.includes(c))
  return r < 0 ? null : r
}

function strokeCount(dir, ch) {
  const hex = ch.codePointAt(0).toString(16).padStart(5, '0')
  const file = join(dir, `${hex}.svg`)
  if (!existsSync(file)) throw new Error(`${ch}: KanjiVG file ${hex}.svg not found`)
  const svg = readFileSync(file, 'utf8')
  let n = 0
  for (const m of svg.matchAll(/<path\b[^>]*>/g)) if (/\bid="kvg:[0-9a-f]+-s\d+"/.test(m[0])) n++
  if (n === 0) throw new Error(`${ch}: no stroke paths in ${hex}.svg`)
  return n
}

function kanjidicGrades(file) {
  const xml = readFileSync(file, 'utf8')
  const out = new Map()
  for (const m of xml.matchAll(/<character>([\s\S]*?)<\/character>/g)) {
    const lit = /<literal>(.*?)<\/literal>/.exec(m[1])?.[1]
    const grade = /<grade>(\d+)<\/grade>/.exec(m[1])?.[1]
    if (lit && grade && Number(grade) <= 6) out.set(lit, Number(grade))
  }
  return out
}

async function main(argv) {
  const opt = (name, def) => {
    const i = argv.indexOf(name)
    return i >= 0 ? argv[i + 1] : def
  }
  const kanjivg = opt('--kanjivg', '.cache/kanjivg/kanji')
  const kanjidic = opt('--kanjidic2', null)

  const joyo = parseJoyo(await readPages(JOYO_PDF))
  const onkun = parseOnkun(await readPages(ONKUN_PDF), joyo.map)
  if (onkun.recovered.length) console.log(`割り振り表: kanji without text recovered by 常用漢字表 order: ${onkun.recovered.join(' ')}`)
  const errors = [...onkun.problems]
  // Every 常用漢字 (2,136) must be found in both tables; a broken row would change these counts.
  if (onkun.order.length !== 2136) {
    const missing = [...joyo.map.keys()].filter((ch) => !onkun.entries.has(ch)).join('')
    errors.push(`割り振り表: ${onkun.order.length} kanji, expected 2136 (not found: ${missing})`)
  }
  if (joyo.map.size !== 2136) errors.push(`常用漢字表: ${joyo.map.size} kanji, expected 2136`)

  const result = []
  for (const ch of onkun.order) {
    const e = onkun.entries.get(ch)
    if (e.grade === null) continue
    const joyoReadings = joyo.map.get(ch)
    const readings = []
    const elementary = e.readings.filter((r) => r.level === 0)
    const override = PREFECTURE_READINGS[ch]
    if (override) {
      if (elementary.length > 0) errors.push(`${ch}: has 「小」 readings; remove it from PREFECTURE_READINGS`)
      result.push({ char: ch, grade: e.grade, strokeCount: strokeCount(kanjivg, ch), readings: override })
      continue
    }
    for (const { kana } of elementary) {
      if (KATA.test(kana)) {
        readings.push(toHira(kana))
        continue
      }
      const examples = joyoReadings?.get(kana)
      if (!examples) {
        errors.push(`${ch}: kun reading ${kana} not found in 常用漢字表`)
        continue
      }
      readings.push(splitOkurigana(ch, kana, examples))
    }
    if (readings.length === 0) errors.push(`${ch}: no elementary-school reading`)
    result.push({ char: ch, grade: e.grade, strokeCount: strokeCount(kanjivg, ch), readings: [...new Set(readings)] })
  }

  const counts = GRADE_COUNTS.map((_, g) => result.filter((k) => k.grade === g + 1).length)
  if (counts.join() !== GRADE_COUNTS.join()) errors.push(`grade counts ${counts.join('/')} != ${GRADE_COUNTS.join('/')}`)

  if (kanjidic) {
    const kd = kanjidicGrades(kanjidic)
    const ours = new Map(result.map((k) => [k.char, k.grade]))
    for (const [ch, g] of ours) if (kd.get(ch) !== g) console.log(`KANJIDIC2 differs: ${ch} MEXT ${g} / KANJIDIC2 ${kd.get(ch)}`)
    for (const [ch, g] of kd) if (!ours.has(ch)) console.log(`KANJIDIC2 differs: ${ch} MEXT - / KANJIDIC2 ${g}`)
  }

  if (errors.length) {
    console.error(errors.join('\n'))
    process.exit(1)
  }
  writeFileSync(OUT, JSON.stringify(result, null, 1) + '\n')
  console.log(`wrote ${OUT} (${result.length} kanji: ${counts.join('/')})`)
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2))
