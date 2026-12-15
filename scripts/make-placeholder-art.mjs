// 対応表（public/art/art-manifest.json）の各 form のファイルがなければ、仮の絵を
// public/art/placeholder/<id>-<form>.svg に作り、対応表の forms をそれに向ける。
// 出力は決まっているので、何度流しても同じファイルになる。
// 自分の絵に置きかえたあとに流しても、ファイルがある form には何もしない。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ART = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'art')
const MANIFEST = join(ART, 'art-manifest.json')
const FONT = "'Hiragino Maru Gothic ProN', 'Yu Gothic UI', 'Meiryo', 'Noto Sans JP', sans-serif"

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function svgFor(c, index, form) {
  const hue = (index * 47) % 360
  const fill = `hsl(${hue}, 75%, 90%)`
  const edge = `hsl(${hue}, 55%, 40%)`
  const ink = `hsl(${hue}, 60%, 22%)`
  const size = Math.min(44, Math.floor(240 / [...c.name].length))
  // 敵・ボスは左向き、最初の3匹は右向き
  const arrow = c.kind === 'starter' ? '250,10 280,10 280,3 296,16 280,29 280,22 250,22' : '50,10 20,10 20,3 4,16 20,29 20,22 50,22'
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 200" width="300" height="200">
  <rect x="14" y="30" width="272" height="160" rx="64" fill="${fill}" stroke="${edge}" stroke-width="6"/>
  <polygon points="${arrow}" fill="${edge}"/>
  <text x="150" y="110" text-anchor="middle" font-family="${FONT}" font-size="${size}" font-weight="700" fill="${ink}">${esc(c.name)}</text>
  <text x="150" y="152" text-anchor="middle" font-family="${FONT}" font-size="24" fill="${ink}">だんかい ${form}</text>
</svg>
`
}

const line = (c) => {
  const parts = [`"id": ${JSON.stringify(c.id)}`, `"name": ${JSON.stringify(c.name)}`, `"kind": ${JSON.stringify(c.kind)}`]
  if (c.grade !== undefined) parts.push(`"grade": ${c.grade}`)
  parts.push(`"forms": [${c.forms.map((f) => JSON.stringify(f)).join(', ')}]`)
  return `    { ${parts.join(', ')} }`
}

const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'))
let created = 0
let redirected = 0
manifest.creatures.forEach((c, index) => {
  // すがたの数は creature ごとに ちがう（forms の数が そのまま その子の数）
  for (let i = 0; i < c.forms.length; i++) {
    const file = c.forms[i]
    if (file && existsSync(join(ART, file))) continue
    const form = i + 1
    const rel = `placeholder/${c.id}-${form}.svg`
    mkdirSync(join(ART, 'placeholder'), { recursive: true })
    writeFileSync(join(ART, rel), svgFor(c, index, form), 'utf8')
    created++
    if (file !== rel) {
      c.forms[i] = rel
      redirected++
    }
  }
})

if (redirected > 0) {
  const fb = manifest.fallbackEnemy
  const text = `{\n  "creatures": [\n${manifest.creatures.map(line).join(',\n')}\n  ],\n  "fallbackEnemy": { "file": ${JSON.stringify(fb.file)}, "name": ${JSON.stringify(fb.name)} }\n}\n`
  writeFileSync(MANIFEST, text, 'utf8')
}
console.log(`placeholder art: ${created} files written, ${redirected} forms redirected`)
