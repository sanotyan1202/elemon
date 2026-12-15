// まるい フォントの サブセットに 入れる 文字を あつめる（scripts/make-font-subset.mjs と テストで つかう）
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as fontkit from 'fontkit'
import { parseAst } from 'rolldown/parseAst'

export const FONT_WEIGHTS = [500, 800]
export const SOURCE_FONT = (w) => `node_modules/@fontsource/m-plus-rounded-1c/files/m-plus-rounded-1c-japanese-${w}-normal.woff2`
export const SUBSET_FONT = (w) => `public/fonts/mplus-rounded-${w}.woff2`

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => String.fromCodePoint(from + i)).join('')

/** データに なくても 出しうる 文字（ブロックごと と よく つかう 記号） */
export const SAFETY_CHARS =
  range(0x20, 0x7e) + // ASCII
  range(0x3000, 0x303f) + // 和文の 記号（、。「」『』〜 など）
  range(0x3041, 0x309f) + // ひらがな
  range(0x30a0, 0x30ff) + // カタカナ
  range(0xff01, 0xff5e) + // 全角の 英数字・記号
  'ー〜～！？「」『』（）【】・…‥、。：；“”‘’＋－×÷＝％＆＃＠→←↑↓○●◎△▲▽▼□■◇◆☆★♪♡♥※〒々〆ヶヵ'

const walkFiles = (dir, ext) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name)
    if (e.isDirectory()) return walkFiles(p, ext)
    return ext.some((x) => e.name.endsWith(x)) ? [p] : []
  })

/** JSON の キーと 文字列の 値を すべて */
function jsonStrings(v, out) {
  if (typeof v === 'string') out.push(v)
  else if (Array.isArray(v)) for (const x of v) jsonStrings(x, out)
  else if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      out.push(k)
      jsonStrings(x, out)
    }
  }
  return out
}

/** ソースの 文字列・テンプレート・JSX の 文字（コメントと 正規表現は 入れない） */
export function codeStrings(code, filename) {
  const out = []
  const visit = (n) => {
    if (Array.isArray(n)) return n.forEach(visit)
    if (!n || typeof n !== 'object') return
    if (n.type === 'Literal' && typeof n.value === 'string') out.push(n.value)
    else if (n.type === 'TemplateElement') out.push(n.value.cooked ?? n.value.raw)
    else if (n.type === 'JSXText') out.push(n.value)
    for (const k in n) if (k !== 'parent' && typeof n[k] === 'object') visit(n[k])
  }
  visit(parseAst(code, { lang: filename.endsWith('x') ? 'tsx' : 'ts' }, filename))
  return out
}

/** CSS の 文字列（content: '★' など） */
const cssStrings = (css) => [...css.matchAll(/(['"])(.*?)\1/g)].map((m) => m[2])

/** アプリが 出しうる 文字（ソースの テキスト ＋ SAFETY_CHARS）。root は リポジトリの ルート */
export function collectChars(root = '.') {
  const r = (p) => join(root, p)
  const texts = [SAFETY_CHARS]
  const jsonFiles = [
    r('data/source/kanji-master.json'),
    ...walkFiles(r('data/source/examples'), ['.json']),
    ...walkFiles(r('public/data'), ['.json']),
    r('public/art/art-manifest.json'),
  ]
  for (const f of jsonFiles) jsonStrings(JSON.parse(readFileSync(f, 'utf8')), texts)
  for (const f of walkFiles(r('src'), ['.ts', '.tsx'])) texts.push(...codeStrings(readFileSync(f, 'utf8'), f))
  for (const f of walkFiles(r('src'), ['.css'])) texts.push(...cssStrings(readFileSync(f, 'utf8')))
  texts.push(readFileSync(r('index.html'), 'utf8'))
  const chars = new Set()
  for (const t of texts) for (const ch of t) if (ch.codePointAt(0) >= 0x20) chars.add(ch)
  return [...chars].sort((a, b) => a.codePointAt(0) - b.codePointAt(0)).join('')
}

/** フォントの cmap に ある コードポイント */
export function fontCodePoints(path) {
  return new Set(fontkit.openSync(path).characterSet)
}
