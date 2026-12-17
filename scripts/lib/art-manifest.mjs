// public/art/art-manifest.json を 決まった形の文字列にする（1行に1ぴき・1エリア）。
// しらない キーも けさずに のこす。

const inline = (obj) =>
  `{ ${Object.entries(obj)
    .map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`)
    .join(', ')} }`

const creatureLine = (c) => {
  const parts = [`"id": ${JSON.stringify(c.id)}`, `"name": ${JSON.stringify(c.name)}`, `"kind": ${JSON.stringify(c.kind)}`]
  if (c.grade !== undefined) parts.push(`"grade": ${c.grade}`)
  if (c.variantOf !== undefined) parts.push(`"variantOf": ${JSON.stringify(c.variantOf)}`)
  // みんなの レア（どの子でも 会える）と、最初の3匹ごとの とくべつな レアモンスター
  if (c.rare !== undefined) parts.push(`"rare": ${JSON.stringify(c.rare)}`)
  if (c.exclusiveTo !== undefined) parts.push(`"exclusiveTo": ${JSON.stringify(c.exclusiveTo)}`)
  if (c.rareGrades !== undefined) parts.push(`"rareGrades": [${c.rareGrades.map((g) => JSON.stringify(g)).join(', ')}]`)
  parts.push(`"forms": [${c.forms.map((f) => JSON.stringify(f)).join(', ')}]`)
  // しんかする レベル（モンスターごと）
  if (c.evolveAt !== undefined) parts.push(`"evolveAt": [${c.evolveAt.map((n) => JSON.stringify(n)).join(', ')}]`)
  // Lv.1 の こうげき・たいりょく（バトル v4）
  if (c.stats !== undefined) parts.push(`"stats": ${inline(c.stats)}`)
  if (c.description !== undefined) parts.push(`"description": ${JSON.stringify(c.description)}`)
  // しんかで なにが かわったか（forms の数 - 1 こ）
  if (c.evolveNotes !== undefined) parts.push(`"evolveNotes": [${c.evolveNotes.map((n) => JSON.stringify(n)).join(', ')}]`)
  // しんかした すがたの なまえ（forms の数 - 1 こ）
  if (c.formNames !== undefined) parts.push(`"formNames": [${c.formNames.map((n) => JSON.stringify(n)).join(', ')}]`)
  return `    { ${parts.join(', ')} }`
}

/** manifest を「1行に1ぴき」「1行に1エリア」の形で文字列にする */
export function formatManifest(m) {
  const { creatures, fallbackEnemy: fb, areas, titleBg, ...rest } = m
  const blocks = [
    `  "creatures": [\n${creatures.map(creatureLine).join(',\n')}\n  ]`,
    `  "fallbackEnemy": { "file": ${JSON.stringify(fb.file)}, "name": ${JSON.stringify(fb.name)} }`,
  ]
  if (areas !== undefined) {
    const lines = Object.entries(areas).map(([k, a]) => `    ${JSON.stringify(k)}: ${inline(a)}`)
    blocks.push(lines.length ? `  "areas": {\n${lines.join(',\n')}\n  }` : '  "areas": {}')
  }
  if (titleBg !== undefined) blocks.push(`  "titleBg": ${JSON.stringify(titleBg)}`)
  for (const [k, v] of Object.entries(rest)) blocks.push(`  ${JSON.stringify(k)}: ${JSON.stringify(v)}`)
  return `{\n${blocks.join(',\n')}\n}\n`
}
