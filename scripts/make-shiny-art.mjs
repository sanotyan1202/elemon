// ボスの「いろちがい」の絵を つくる。ボスの各 form を色相回転して WebP にし、art-manifest.json に足す。
// 使い方: npm run shiny   （すでにある ファイル・エントリは とばす＝なんど走らせても同じ）
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'

const ART = 'public/art'
const MANIFEST = join(ART, 'art-manifest.json')
const MAX_BYTES = 120 * 1024

/** s1 / s2 の色の変え方と なまえの うしろ */
const VARIANTS = [
  { key: 's1', suffix: 'ひかり', hue: 120, saturation: 1.05, brightness: 1.02 },
  { key: 's2', suffix: 'かげ', hue: -120, saturation: 1.1, brightness: 1.05 },
]

async function makeWebp(srcPath, dstPath, v) {
  let size = 0
  for (const quality of [82, 74, 66, 58]) {
    const buf = await sharp(srcPath)
      .modulate({ hue: v.hue, saturation: v.saturation, brightness: v.brightness })
      .webp({ quality, effort: 5 })
      .toBuffer()
    size = buf.length
    writeFileSync(dstPath, buf)
    if (size <= MAX_BYTES) break
  }
  return size
}

const line = (e) =>
  `    { "id": ${JSON.stringify(e.id)}, "name": ${JSON.stringify(e.name)}, "kind": "boss", "grade": ${e.grade}, ` +
  `"variantOf": ${JSON.stringify(e.variantOf)}, "forms": [${e.forms.map((f) => JSON.stringify(f)).join(', ')}] }`

const text = readFileSync(MANIFEST, 'utf8')
const json = JSON.parse(text)
const have = new Set(json.creatures.map((c) => c.id))
const bosses = new Map(json.creatures.filter((c) => c.kind === 'boss' && !c.variantOf).map((c) => [c.id, c]))
const out = []
for (const l of text.split('\n')) {
  out.push(l)
  const boss = bosses.get(/"id": "([^"]+)"/.exec(l)?.[1])
  if (!boss) continue
  const added = []
  for (const v of VARIANTS) {
    const vid = `${boss.id}-${v.key}`
    const forms = boss.forms.map((f, i) => `generated/${vid}-${i + 1}.webp`)
    for (let i = 0; i < forms.length; i++) {
      const dst = join(ART, forms[i])
      if (existsSync(dst)) continue
      const n = await makeWebp(join(ART, boss.forms[i]), dst, v)
      console.log(`${forms[i]} ${(n / 1024).toFixed(1)}KB`)
    }
    if (!have.has(vid)) added.push({ id: vid, name: `${boss.name}・${v.suffix}`, grade: boss.grade, variantOf: boss.id, forms })
  }
  if (added.length === 0) continue
  const hadComma = l.trimEnd().endsWith(',')
  if (!hadComma) out[out.length - 1] = l.trimEnd() + ','
  added.forEach((e, i) => out.push(line(e) + (i === added.length - 1 && !hadComma ? '' : ',')))
}
writeFileSync(MANIFEST, out.join('\n'), 'utf8')
console.log('done')
