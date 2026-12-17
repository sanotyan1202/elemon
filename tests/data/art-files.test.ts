import { existsSync, readFileSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { areaOf, bossOf, enemiesOf, parseArtManifest, rareEnemyFor, variantsOf, type Creature } from '../../src/core/art'
import { plainText } from '../../src/core/kanjiText'
import { SPECIES } from '../../src/core/monster'

const ROOT = 'public/'
const manifest = () => parseArtManifest(JSON.parse(readFileSync('public/art/art-manifest.json', 'utf8')))

const allSrcs = () => {
  const m = manifest()
  return [...m.creatures.flatMap((c) => c.forms), m.fallbackEnemy.src]
}

describe('art files', () => {
  it('has the 3 starters with 3 forms, and enemies/bosses with 1-3 forms mixed in each grade', () => {
    const m = manifest()
    for (const c of m.creatures.filter((c) => c.kind !== 'starter')) {
      expect(c.forms.length, c.id).toBeGreaterThanOrEqual(1)
      expect(c.forms.length, c.id).toBeLessThanOrEqual(3)
    }
    for (const g of [1, 2, 3, 4, 5, 6] as const) {
      const counts = new Set(enemiesOf(m, g).map((c) => c.forms.length))
      expect(counts.size, `grade ${g}`).toBe(3)
      expect(bossOf(m, g)!.forms.length, `boss ${g}`).toBeGreaterThanOrEqual(2)
    }
    const starters = m.creatures.filter((c) => c.kind === 'starter')
    expect(starters.map((c) => c.id).sort()).toEqual([...SPECIES].sort())
    for (const s of starters) expect(s.forms).toHaveLength(3)
  })

  it('every form file exists and is a safe SVG or PNG', () => {
    for (const src of allSrcs()) {
      expect(src.startsWith('art/'), src).toBe(true)
      const path = ROOT + src
      expect(existsSync(path), src).toBe(true)
      expect(/\.(svg|png|jpg|webp)$/.test(src), src).toBe(true)
      // SVG は 40KB、AIで つくった絵（WebP など）は 128KB まで（ぜんぶ プリキャッシュされるので小さく）
      expect(statSync(path).size, src).toBeLessThan((src.endsWith('.svg') ? 40 : 128) * 1024)
      if (!src.endsWith('.svg')) continue
      const text = readFileSync(path, 'utf8')
      expect(text, src).toMatch(/viewBox="/)
      expect(text, src).not.toMatch(/<script/i)
      expect(text, src).not.toMatch(/\son[a-z]+\s*=/i)
      // SVG ファイルとして表示するには xmlns の宣言が必須。それ以外の http（外部参照）は禁止
      expect(text, src).toContain('xmlns="http://www.w3.org/2000/svg"')
      expect(text.replace('xmlns="http://www.w3.org/2000/svg"', ''), src).not.toMatch(/http/i)
    }
  })

  it('has 10/20/25/25/25/25 enemies and a boss for grades 1-6, one rare per world (3 per starter + 3 common), with unique names', () => {
    const m = manifest()
    const names: string[] = SPECIES.map((s) => m.byId.get(s)!.name)
    const enemyCounts = { 1: 10, 2: 20, 3: 25, 4: 25, 5: 25, 6: 25 } as const
    for (const g of [1, 2, 3, 4, 5, 6] as const) {
      const list = enemiesOf(m, g)
      expect(list, `grade ${g}`).toHaveLength(enemyCounts[g])
      // 対応表の じゅん: g<学年>-01, -02, … と すきまなく ならぶ（まえからの 10匹が さいしょ）
      expect(list.map((c) => c.id)).toEqual(list.map((_, i) => `g${g}-${String(i + 1).padStart(2, '0')}`))
      // すがたの 数は 1〜3を まぜる（どれも 1/5 いじょう）
      for (const k of [1, 2, 3]) expect(list.filter((c) => c.forms.length === k).length, `grade ${g} forms ${k}`).toBeGreaterThanOrEqual(list.length / 5)
      const boss = bossOf(m, g)
      expect(boss, `boss ${g}`).not.toBeNull()
      for (const c of [...list, boss!]) {
        // なまえは じぶんで かえてよい（かな・かんじ・アルファベット）。からでなく 12もじまで
        expect(c.name.trim().length, c.id).toBeGreaterThan(0)
        expect([...c.name].length, c.id).toBeLessThanOrEqual(12)
        names.push(c.name)
      }
      expect(boss!.id).toBe(`g${g}-boss`)
    }
    expect(m.creatures.filter((c) => c.kind !== 'starter' && !c.variantOf && !c.rare)).toHaveLength(136)
    const checkRare = (c: Creature) => {
      expect(c.kind, c.id).toBe('enemy')
      expect(c.rare, c.id).toBe(true)
      expect(c.grade, c.id).toBe(Math.min(...c.rareGrades!))
      expect(c.forms.every((f) => f === `art/generated/${c.id}-${c.forms.indexOf(f) + 1}.webp`), c.id).toBe(true)
      expect(c.name.trim().length, c.id).toBeGreaterThan(0)
      expect([...c.name].length, c.id).toBeLessThanOrEqual(12)
      names.push(c.name)
    }
    // 最初の3匹ごとの とくべつな レアモンスター: 3びきずつ（ワールド1・3・5）
    for (const s of SPECIES) {
      const list = m.creatures.filter((c) => c.exclusiveTo === s)
      expect(list.map((c) => c.id)).toEqual([1, 2, 3].map((n) => `ex-${s}-${n}`))
      expect(list.map((c) => c.rareGrades)).toEqual([[1], [3], [5]])
      list.forEach(checkRare)
    }
    // みんなの レア（どの子でも 会える）: ワールド2・4・6に 1びきずつ
    const common = m.creatures.filter((c) => c.rare && !c.exclusiveTo)
    expect(common.map((c) => c.id)).toEqual(['rare-g2', 'rare-g4', 'rare-g6'])
    expect(common.map((c) => c.rareGrades)).toEqual([[2], [4], [6]])
    common.forEach(checkRare)
    expect(m.creatures.filter((c) => c.rare)).toHaveLength(12)
    // どの子を えらんでも、どの ワールドにも レアは ちょうど 1しゅるい
    for (const s of SPECIES) {
      for (const g of [1, 2, 3, 4, 5, 6] as const) {
        const here = m.creatures.filter((c) => c.rareGrades?.includes(g) && (!c.exclusiveTo || c.exclusiveTo === s))
        expect(here, `${s} world ${g}`).toHaveLength(1)
        expect(rareEnemyFor(m, s, g)?.id).toBe(here[0].id)
      }
    }
    // いろちがい: 各ボスに s1 / s2、形の数は元と同じ、なまえは ふつうと ちがう
    for (const g of [1, 2, 3, 4, 5, 6] as const) {
      const boss = bossOf(m, g)!
      const vs = variantsOf(m, boss.id)
      expect(vs.map((v) => v.id), boss.id).toEqual([`${boss.id}-s1`, `${boss.id}-s2`])
      for (const v of vs) {
        expect(v.kind).toBe('boss')
        expect(v.grade).toBe(g)
        expect(v.forms).toHaveLength(boss.forms.length)
        expect(v.forms.every((f) => f.endsWith('.webp') && f.includes(`${v.id}-`)), v.id).toBe(true)
        expect([...v.name].length, v.id).toBeLessThanOrEqual(12)
        names.push(v.name)
      }
    }
    expect(m.creatures.filter((c) => c.variantOf)).toHaveLength(12)
    expect(new Set(names).size).toBe(names.length)
    expect(new Set(m.creatures.map((c) => c.id)).size).toBe(m.creatures.length)
  })

  it('has map and battle backgrounds for grades 1-6 and a title background, small enough to precache', () => {
    const m = manifest()
    const names = ['はじまりの そうげん', 'ほのおの かざん', 'すなあらしの さばく', 'なみまの うみ', 'まよいの もり', 'そらの しろ']
    const check = (src: string, kb: number) => {
      expect(src, src).toMatch(/^art\/bg\/.+\.webp$/)
      expect(existsSync(ROOT + src), src).toBe(true)
      expect(statSync(ROOT + src).size, src).toBeLessThanOrEqual(kb * 1024)
    }
    for (const g of [1, 2, 3, 4, 5, 6] as const) {
      const a = areaOf(m, g)!
      expect(a, `grade ${g}`).toBeTruthy()
      expect(plainText(a.name)).toBe(names[g - 1])
      check(a.mapBg, 200)
      check(a.battleBg, 120)
    }
    check(m.titleBg!, 200)
  })

  it('boss SVG files are 300x200 (PNG and other replacements are skipped)', () => {
    const m = manifest()
    for (const g of [1, 2, 3, 4, 5, 6] as const) {
      const src = bossOf(m, g)!.forms[0]
      if (!src.endsWith('.svg')) continue
      expect(readFileSync(ROOT + src, 'utf8'), src).toContain('viewBox="0 0 300 200"')
    }
  })
})
