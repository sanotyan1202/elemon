// まるい フォント（M PLUS Rounded 1c）を アプリが 出しうる 文字だけに しぼる。
// 文字や データを かえたら `npm run font-subset` で 作りなおす（tests/data/font-subset.test.ts が 見はる）
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import subsetFont from 'subset-font'
import { collectChars, FONT_WEIGHTS, SOURCE_FONT, SUBSET_FONT } from './lib/font-chars.mjs'

const chars = collectChars()
console.log(`${[...chars].length} characters`)
for (const w of FONT_WEIGHTS) {
  const src = SOURCE_FONT(w)
  const out = SUBSET_FONT(w)
  const buf = await subsetFont(readFileSync(src), chars, { targetFormat: 'woff2' })
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, buf)
  const kb = (n) => `${(n / 1024).toFixed(0)} KiB`
  console.log(`${out}: ${kb(statSync(src).size)} -> ${kb(buf.length)}`)
}
