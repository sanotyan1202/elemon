import { describe, expect, it } from 'vitest'
import { areaOf, bossOf, creature, enemiesOf, formArt, parseArtManifest, pickEnemy, variantsOf } from '../../src/core/art'
import { seededRng } from '../../src/core/random'

const starter = (id: string) => ({
  id,
  name: id,
  kind: 'starter',
  forms: [1, 2, 3].map((n) => `monsters/${id}-${n}.svg`),
})
const enemy = (id: string, grade: number) => ({
  id,
  name: id,
  kind: 'enemy',
  grade,
  forms: [1, 2, 3].map((n) => `enemies/${id}-${n}.svg`),
})

const raw = () => ({
  creatures: [
    starter('seiryu'),
    starter('byakko'),
    starter('suzaku'),
    enemy('g1-01', 1),
    enemy('g1-02', 1),
    enemy('g1-03', 1),
    enemy('g2-01', 2),
    { id: 'g1-boss', name: 'ボス', kind: 'boss', grade: 1, forms: ['bosses/g1-1.svg', 'bosses/g1-2.svg', 'bosses/g1-3.svg'] },
  ] as any[],
  fallbackEnemy: { file: 'fallback-enemy.svg', name: 'まもの' },
})

describe('art manifest', () => {
  it('parses creatures with 3 forms for starters and 1-3 for others', () => {
    const m = parseArtManifest(raw())
    expect(m.creatures).toHaveLength(8)
    expect(creature(m, 'seiryu')!.forms).toHaveLength(3)
    expect(creature(m, 'seiryu')!.forms[0]).toBe('art/monsters/seiryu-1.svg')
    expect(creature(m, 'g1-01')!.forms).toHaveLength(3)
    expect(creature(m, 'g1-01')!.grade).toBe(1)
    expect(creature(m, 'nope')).toBeNull()
    expect(m.fallbackEnemy).toEqual({ src: 'art/fallback-enemy.svg', name: 'まもの' })
    const r = raw()
    r.creatures[0].forms = r.creatures[0].forms.slice(0, 2)
    expect(() => parseArtManifest(r)).toThrow()
    const r1 = raw()
    r1.creatures[0].forms.push('monsters/extra.svg')
    expect(() => parseArtManifest(r1)).toThrow()
    const r2 = raw()
    r2.creatures[3].forms.push('enemies/extra.svg')
    expect(() => parseArtManifest(r2)).toThrow()
    const r3 = raw()
    r3.creatures[3].forms = []
    expect(() => parseArtManifest(r3)).toThrow()
    const r4 = raw()
    r4.creatures[3].forms = ['enemies/a.svg']
    r4.creatures[7].forms = ['bosses/a.svg', 'bosses/b.svg']
    const ok = parseArtManifest(r4)
    expect(creature(ok, 'g1-01')!.forms).toHaveLength(1)
    expect(creature(ok, 'g1-boss')!.forms).toHaveLength(2)
  })

  it('rejects duplicate ids and enemies without grade', () => {
    const dup = raw()
    dup.creatures[4] = { ...dup.creatures[3] }
    expect(() => parseArtManifest(dup)).toThrow()
    const noGrade = raw()
    delete noGrade.creatures[3].grade
    expect(() => parseArtManifest(noGrade)).toThrow()
    const noGradeBoss = raw()
    delete noGradeBoss.creatures[7].grade
    expect(() => parseArtManifest(noGradeBoss)).toThrow()
  })

  it('requires all three starters', () => {
    const r = raw()
    r.creatures = r.creatures.filter((c) => c.id !== 'byakko')
    expect(() => parseArtManifest(r)).toThrow(/byakko/)
    const asEnemy = raw()
    asEnemy.creatures[1] = enemy('byakko', 1)
    expect(() => parseArtManifest(asEnemy)).toThrow(/byakko/)
  })

  it('rejects malformed manifests', () => {
    expect(() => parseArtManifest(null)).toThrow()
    expect(() => parseArtManifest({ ...raw(), fallbackEnemy: { file: 1, name: 'x' } })).toThrow()
    expect(() => parseArtManifest({ ...raw(), creatures: {} })).toThrow()
    const abs = raw()
    abs.creatures[3].forms[0] = '/enemies/a.svg'
    expect(() => parseArtManifest(abs)).toThrow()
    const kind = raw()
    kind.creatures[3].kind = 'pet'
    expect(() => parseArtManifest(kind)).toThrow()
  })

  it('parses an optional description', () => {
    const r = raw()
    r.creatures[3].description = 'ぷるぷるの スライム。'
    const m = parseArtManifest(r)
    expect(creature(m, 'g1-01')!.description).toBe('ぷるぷるの スライム。')
    expect(creature(m, 'g1-02')!.description).toBeUndefined()
    expect('description' in creature(m, 'g1-02')!).toBe(false)
    const bad = raw()
    bad.creatures[3].description = 3
    expect(() => parseArtManifest(bad)).toThrow(/description/)
    const empty = raw()
    empty.creatures[3].description = ''
    expect(() => parseArtManifest(empty)).toThrow(/description/)
  })

  it('the real manifest has a kid-friendly description for every creature', async () => {
    const { readFileSync } = await import('node:fs')
    const m = parseArtManifest(JSON.parse(readFileSync('public/art/art-manifest.json', 'utf8')))
    for (const c of m.creatures) {
      expect(c.description, c.id).toBeTruthy()
      // 1〜2文で みじかく
      expect(c.description!.length, c.id).toBeLessThanOrEqual(60)
      expect(c.description!.split('。').filter(Boolean).length, c.id).toBeLessThanOrEqual(2)
    }
    // いろちがいも 元の子とは べつの 説明
    for (const c of m.creatures.filter((x) => x.variantOf)) {
      expect(c.description, c.id).not.toBe(creature(m, c.variantOf!)!.description)
    }
    expect(new Set(m.creatures.map((c) => c.description)).size).toBe(m.creatures.length)
  })

  it('areas and titleBg are optional (older manifests still load)', () => {
    const m = parseArtManifest(raw())
    expect(m.areas).toEqual({})
    expect(areaOf(m, 1)).toBeNull()
    expect(m.titleBg).toBeNull()
  })

  it('parses areas per grade and the title background', () => {
    const r: any = {
      ...raw(),
      areas: {
        '1': { name: 'はじまりの そうげん', mapBg: 'bg/map-1.webp', battleBg: 'bg/battle-1.webp' },
        '3': { name: 'すなあらしの さばく', mapBg: 'bg/map-3.webp', battleBg: 'bg/battle-3.webp' },
      },
      titleBg: 'bg/title.webp',
    }
    const m = parseArtManifest(r)
    expect(areaOf(m, 1)).toEqual({ name: 'はじまりの そうげん', mapBg: 'art/bg/map-1.webp', battleBg: 'art/bg/battle-1.webp' })
    expect(areaOf(m, 3)!.battleBg).toBe('art/bg/battle-3.webp')
    expect(areaOf(m, 2)).toBeNull()
    expect(m.titleBg).toBe('art/bg/title.webp')
  })

  it('rejects malformed areas and titleBg', () => {
    const area = { name: 'x', mapBg: 'bg/m.webp', battleBg: 'bg/b.webp' }
    const bad = (extra: any) => () => parseArtManifest({ ...raw(), ...extra })
    expect(bad({ areas: [] })).toThrow(/areas/)
    expect(bad({ areas: { '7': area } })).toThrow(/areas\.7/)
    expect(bad({ areas: { one: area } })).toThrow(/areas/)
    expect(bad({ areas: { '1': { ...area, name: '' } } })).toThrow(/name/)
    expect(bad({ areas: { '1': { ...area, mapBg: '/bg/m.webp' } } })).toThrow(/mapBg/)
    expect(bad({ areas: { '1': { name: 'x', mapBg: 'bg/m.webp' } } })).toThrow(/battleBg/)
    expect(bad({ areas: { '1': null } })).toThrow()
    expect(bad({ titleBg: '' })).toThrow(/titleBg/)
    expect(bad({ titleBg: 3 })).toThrow(/titleBg/)
  })

  it('formArt clamps the form', () => {
    const m = parseArtManifest(raw())
    const c = creature(m, 'seiryu')!
    expect(formArt(c, 1)).toEqual({ src: 'art/monsters/seiryu-1.svg', name: 'seiryu' })
    expect(formArt(c, 3).src).toBe('art/monsters/seiryu-3.svg')
    expect(formArt(c, 0).src).toBe('art/monsters/seiryu-1.svg')
    expect(formArt(c, 9).src).toBe('art/monsters/seiryu-3.svg')
    const e = creature(m, 'g1-01')!
    expect(formArt(e, 5).src).toBe('art/enemies/g1-01-3.svg')
  })

  it('lists enemies and the boss of a grade', () => {
    const m = parseArtManifest(raw())
    expect(enemiesOf(m, 1).map((c) => c.id)).toEqual(['g1-01', 'g1-02', 'g1-03'])
    expect(enemiesOf(m, 3)).toEqual([])
    expect(bossOf(m, 1)!.id).toBe('g1-boss')
    expect(bossOf(m, 2)).toBeNull()
  })

  it('parses variants; bossOf / enemiesOf / pickEnemy never return them', () => {
    const r = raw()
    const variant = (id: string) => ({ id, name: id, kind: 'boss', grade: 1, variantOf: 'g1-boss', forms: ['bosses/v.svg'] })
    // 変種を ボスより 前に置いても bossOf は元のボス
    r.creatures.splice(3, 0, variant('g1-boss-s1'), variant('g1-boss-s2'))
    const m = parseArtManifest(r)
    expect(creature(m, 'g1-boss-s1')!.variantOf).toBe('g1-boss')
    expect(bossOf(m, 1)!.id).toBe('g1-boss')
    expect(variantsOf(m, 'g1-boss').map((c) => c.id)).toEqual(['g1-boss-s1', 'g1-boss-s2'])
    expect(variantsOf(m, 'g1-01')).toEqual([])
    expect(enemiesOf(m, 1).map((c) => c.id)).toEqual(['g1-01', 'g1-02', 'g1-03'])
    for (let seed = 0; seed < 30; seed++) expect(pickEnemy(m, 1, seededRng(seed))!.kind).toBe('enemy')
  })

  it('rejects a variantOf that is not an existing non-variant boss', () => {
    const bad = (extra: any) => {
      const r = raw()
      r.creatures.push({ id: 'v', name: 'v', kind: 'boss', grade: 1, forms: ['a.svg'], ...extra })
      return () => parseArtManifest(r)
    }
    expect(bad({ variantOf: 'nope' })).toThrow()
    expect(bad({ variantOf: 'g1-01' })).toThrow()
    expect(bad({ variantOf: 'v' })).toThrow()
    expect(bad({ variantOf: 'g1-boss', grade: 2 })).toThrow()
    expect(bad({ variantOf: 'g1-boss' })).not.toThrow()
    expect(() => {
      const r = raw()
      r.creatures[3].variantOf = 'g1-boss'
      parseArtManifest(r)
    }).toThrow()
  })

  it('pickEnemy picks only enemies of the grade and returns null without any', () => {
    const m = parseArtManifest(raw())
    const seen = new Set<string>()
    for (let seed = 0; seed < 50; seed++) seen.add(pickEnemy(m, 1, seededRng(seed))!.id)
    expect([...seen].sort()).toEqual(['g1-01', 'g1-02', 'g1-03'])
    expect(pickEnemy(m, 1, () => 0.999999)!.id).toBe('g1-03')
    expect(pickEnemy(m, 1, () => 0)!.id).toBe('g1-01')
    expect(pickEnemy(m, 3, seededRng(1))).toBeNull()
  })
})
