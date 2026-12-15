// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { codeStrings, collectChars, FONT_WEIGHTS, fontCodePoints, SOURCE_FONT, SUBSET_FONT } from '../../scripts/lib/font-chars.mjs'

describe('font subset', () => {
  it('picks up strings, templates and JSX text but not comments', () => {
    const code = "// 眠\n/* 寝 */\nconst a = '一' + `二${1}三`\nconst re = /[鬼]/\nexport const X = () => <p title=\"四\">五</p>\n"
    const got = codeStrings(code, 'x.tsx').join('')
    for (const ch of '一二三四五') expect(got).toContain(ch)
    for (const ch of '眠寝鬼') expect(got).not.toContain(ch)
  })

  it('collects kanji from the master, UI text and the art manifest', () => {
    const chars = collectChars()
    const master: { char: string }[] = JSON.parse(readFileSync('data/source/kanji-master.json', 'utf8'))
    expect(master.length).toBeGreaterThan(1000)
    const missing = master.map((k) => k.char).filter((ch) => !chars.includes(ch))
    expect(missing).toEqual([])
    // UI の ことば（src）と ずかんの なまえ
    const manifest = JSON.parse(readFileSync('public/art/art-manifest.json', 'utf8'))
    for (const ch of manifest.creatures[0].name) expect(chars).toContain(ch)
  })

  it.each(FONT_WEIGHTS)('the %i subset covers every character the app can show (run `npm run font-subset` if not)', (w) => {
    const source = fontCodePoints(SOURCE_FONT(w))
    const subset = fontCodePoints(SUBSET_FONT(w))
    const missing = [...collectChars()].filter((ch) => source.has(ch.codePointAt(0)!) && !subset.has(ch.codePointAt(0)!))
    expect(missing.join('')).toBe('')
  })
})
