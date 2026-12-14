// Convert KanjiVG SVG files into stroke data (display paths + 16-point polylines).
//   node scripts/build-strokes.mjs <kanjiDir> <grade>
//   node scripts/build-strokes.mjs <kanjiDir> --chars 一二三 --out some.json
// KanjiVG content is untrusted: only regex/string operations are applied to it.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { svgPathProperties } from 'svg-path-properties'

const SIZE = 109
const SAMPLES = 16

export function extractPaths(svg) {
  const ds = []
  for (const m of svg.matchAll(/<path\b[^>]*>/g)) {
    const tag = m[0]
    if (!/\bid="kvg:[0-9a-f]+-s\d+"/.test(tag)) continue
    const d = /\sd="([^"]*)"/.exec(tag)
    if (d) ds.push(d[1])
  }
  return ds
}

export function samplePath(d) {
  const props = new svgPathProperties(d)
  const len = props.getTotalLength()
  const pts = []
  for (let i = 0; i < SAMPLES; i++) {
    const p = props.getPointAtLength((len * i) / (SAMPLES - 1))
    const r = (n) => Math.min(1, Math.max(0, Math.round((n / SIZE) * 1000) / 1000))
    pts.push([r(p.x), r(p.y)])
  }
  return pts
}

function loadChar(dir, ch) {
  const hex = ch.codePointAt(0).toString(16).padStart(5, '0')
  const file = join(dir, `${hex}.svg`)
  let svg
  try {
    svg = readFileSync(file, 'utf8')
  } catch {
    throw new Error(`${ch}: KanjiVG SVG not found (${file})`)
  }
  const d = extractPaths(svg)
  if (d.length === 0) throw new Error(`${ch}: no stroke paths in ${hex}.svg`)
  return { d, pts: d.map(samplePath) }
}

export function main(argv) {
  const dir = argv[0]
  if (!dir) throw new Error('usage: build-strokes.mjs <kanjiDir> <grade> | --chars <chars> --out <file>')
  let chars
  let out
  let counts = null
  if (argv[1] === '--chars') {
    chars = [...argv[2]]
    if (argv[3] !== '--out' || !argv[4]) throw new Error('--chars requires --out <file>')
    out = argv[4]
  } else {
    const grade = Number(argv[1])
    if (!Number.isInteger(grade) || grade < 1 || grade > 6) throw new Error('grade must be 1..6')
    const master = JSON.parse(readFileSync('data/source/kanji-master.json', 'utf8')).filter((k) => k.grade === grade)
    if (master.length === 0) throw new Error(`no kanji of grade ${grade} in kanji-master.json`)
    chars = master.map((k) => k.char)
    counts = new Map(master.map((k) => [k.char, k.strokeCount]))
    out = `public/data/strokes-g${grade}.json`
  }
  const result = {}
  const bad = []
  for (const ch of chars) {
    result[ch] = loadChar(dir, ch)
    if (counts && counts.get(ch) !== result[ch].pts.length) {
      bad.push(`${ch}: master ${counts.get(ch)} vs KanjiVG ${result[ch].pts.length}`)
    }
  }
  if (bad.length) {
    console.error('stroke count mismatch:\n' + bad.join('\n'))
    process.exit(1)
  }
  writeFileSync(out, JSON.stringify(result) + '\n')
  console.log(`wrote ${out} (${chars.length} kanji)`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2))
