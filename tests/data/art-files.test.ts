import { existsSync, readFileSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseArtManifest } from '../../src/core/art'
import { SPECIES } from '../../src/core/monster'

const ROOT = 'public/'
const manifest = () => parseArtManifest(JSON.parse(readFileSync('public/art/art-manifest.json', 'utf8')))

const allEntries = () => {
  const m = manifest()
  return [
    ...SPECIES.flatMap((s) => m.monsters[s]),
    ...Object.values(m.enemies).flatMap((list) => list ?? []),
    ...Object.values(m.bosses).flatMap((b) => (b ? [b] : [])),
    m.fallbackEnemy,
  ]
}

describe('art files', () => {
  it('has 3 species x 5 stages of monsters', () => {
    const m = manifest()
    expect(Object.keys(m.monsters).sort()).toEqual([...SPECIES].sort())
    for (const s of SPECIES) {
      expect(m.monsters[s]).toHaveLength(5)
      m.monsters[s].forEach((e, i) => expect(e.src).toBe(`art/monsters/${s}-${i + 1}.svg`))
    }
  })

  it('every file in the manifest exists under public/art/', () => {
    for (const e of allEntries()) {
      expect(e.src.startsWith('art/')).toBe(true)
      expect(existsSync(ROOT + e.src), e.src).toBe(true)
    }
  })

  it('has 10 enemies each for grades 1 and 2 with unique names', () => {
    const m = manifest()
    const names: string[] = []
    for (const g of [1, 2] as const) {
      const list = m.enemies[g] ?? []
      expect(list, `grade ${g}`).toHaveLength(10)
      list.forEach((e, i) => {
        expect(e.src).toBe(`art/enemies/g${g}-${String(i + 1).padStart(2, '0')}.svg`)
        expect(e.name, e.src).toMatch(/^[ぁ-ゖァ-ヺー]{2,8}$/)
        names.push(e.name)
      })
    }
    expect(new Set(names).size).toBe(20)
  })

  it('has a boss for grades 1 and 2', () => {
    const m = manifest()
    const enemyNames = Object.values(m.enemies).flatMap((list) => (list ?? []).map((e) => e.name))
    for (const g of [1, 2] as const) {
      const boss = m.bosses[g]
      expect(boss, `grade ${g}`).toBeDefined()
      expect(boss!.src).toBe(`art/bosses/g${g}.svg`)
      expect(boss!.name).toMatch(/^[ぁ-ゖァ-ヺー]{2,10}$/)
      expect(enemyNames).not.toContain(boss!.name)
      const text = readFileSync(ROOT + boss!.src, 'utf8')
      expect(text).toContain('viewBox="0 0 300 200"')
    }
    expect(m.bosses[1]!.name).not.toBe(m.bosses[2]!.name)
  })

  it('SVGs have a viewBox, no scripts, no event handlers, no external refs, under 40 KB', () => {
    for (const e of allEntries()) {
      if (!e.src.endsWith('.svg')) continue
      const path = ROOT + e.src
      const text = readFileSync(path, 'utf8')
      expect(text, e.src).toMatch(/viewBox="/)
      expect(text, e.src).not.toMatch(/<script/i)
      expect(text, e.src).not.toMatch(/\son[a-z]+\s*=/i)
      // SVG ファイルとして表示するには xmlns の宣言が必須。それ以外の http（外部参照）は禁止
      expect(text, e.src).toContain('xmlns="http://www.w3.org/2000/svg"')
      expect(text.replace('xmlns="http://www.w3.org/2000/svg"', ''), e.src).not.toMatch(/http/i)
      expect(statSync(path).size, e.src).toBeLessThan(40 * 1024)
    }
  })
})
