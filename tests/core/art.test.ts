import { describe, expect, it } from 'vitest'
import { bossArt, monsterArtByStage, parseArtManifest, pickEnemy } from '../../src/core/art'
import { seededRng } from '../../src/core/random'

const stages = (sp: string) => [1, 2, 3, 4, 5].map((n) => ({ file: `monsters/${sp}-${n}.svg`, name: `${sp}${n}` }))

const raw = () => ({
  monsters: { seiryu: stages('seiryu'), byakko: stages('byakko'), suzaku: stages('suzaku') },
  enemies: {
    '1': [
      { file: 'enemies/g1-01.svg', name: 'いち' },
      { file: 'enemies/g1-02.svg', name: 'に' },
      { file: 'enemies/g1-03.svg', name: 'さん' },
    ],
    '2': [{ file: 'enemies/g2-01.svg', name: 'にねん' }],
  },
  fallbackEnemy: { file: 'fallback-enemy.svg', name: 'まもの' },
})

describe('art manifest', () => {
  it('picks the art for an evolution stage', () => {
    const m = parseArtManifest(raw())
    expect(monsterArtByStage(m, 'seiryu', 1)).toEqual({ src: 'art/monsters/seiryu-1.svg', name: 'seiryu1' })
    expect(monsterArtByStage(m, 'seiryu', 2)).toEqual({ src: 'art/monsters/seiryu-2.svg', name: 'seiryu2' })
    expect(monsterArtByStage(m, 'seiryu', 5)).toEqual({ src: 'art/monsters/seiryu-5.svg', name: 'seiryu5' })
  })

  it('falls back to the fallback enemy for a grade without enemies', () => {
    const m = parseArtManifest(raw())
    expect(pickEnemy(m, 3, seededRng(1))).toEqual({ src: 'art/fallback-enemy.svg', name: 'まもの' })
  })

  it('falls back when the grade has an empty enemy list', () => {
    const r = raw()
    r.enemies['2'] = []
    const m = parseArtManifest(r)
    expect(pickEnemy(m, 2, seededRng(1)).src).toBe('art/fallback-enemy.svg')
  })

  it('picks enemies of the test grade only', () => {
    const m = parseArtManifest(raw())
    const seen = new Set<string>()
    for (let seed = 0; seed < 50; seed++) seen.add(pickEnemy(m, 1, seededRng(seed)).src)
    expect([...seen].sort()).toEqual(['art/enemies/g1-01.svg', 'art/enemies/g1-02.svg', 'art/enemies/g1-03.svg'])
    expect(pickEnemy(m, 1, () => 0.999999).src).toBe('art/enemies/g1-03.svg')
    expect(pickEnemy(m, 1, () => 0).src).toBe('art/enemies/g1-01.svg')
  })

  it('rejects a manifest with fewer than 5 stages', () => {
    const r = raw()
    r.monsters.byakko = r.monsters.byakko.slice(0, 4)
    expect(() => parseArtManifest(r)).toThrow()
  })

  it('rejects malformed manifests', () => {
    expect(() => parseArtManifest(null)).toThrow()
    expect(() => parseArtManifest({ ...raw(), fallbackEnemy: { file: 1, name: 'x' } })).toThrow()
    expect(() => parseArtManifest({ ...raw(), enemies: { '1': [{ file: 'a.svg' }] } })).toThrow()
    expect(() => parseArtManifest({ ...raw(), enemies: { '7': [] } })).toThrow()
    expect(() => parseArtManifest({ ...raw(), monsters: { seiryu: stages('seiryu') } })).toThrow()
  })

  it('accepts empty enemy lists', () => {
    expect(() => parseArtManifest({ ...raw(), enemies: { '1': [], '2': [] } })).not.toThrow()
  })

  it('picks the boss of the grade', () => {
    const m = parseArtManifest({ ...raw(), bosses: { '1': { file: 'bosses/g1.svg', name: 'おにおやぶん' } } })
    expect(bossArt(m, 1)).toEqual({ src: 'art/bosses/g1.svg', name: 'おにおやぶん' })
  })

  it('bossArt falls back for a grade without a boss', () => {
    const m = parseArtManifest({ ...raw(), bosses: { '1': { file: 'bosses/g1.svg', name: 'おにおやぶん' } } })
    expect(bossArt(m, 3)).toEqual({ src: 'art/fallback-enemy.svg', name: 'まもの' })
    // bosses がない対応表でも読める
    expect(bossArt(parseArtManifest(raw()), 1).src).toBe('art/fallback-enemy.svg')
  })

  it('rejects malformed bosses', () => {
    expect(() => parseArtManifest({ ...raw(), bosses: { '7': { file: 'a.svg', name: 'x' } } })).toThrow()
    expect(() => parseArtManifest({ ...raw(), bosses: { '1': [{ file: 'a.svg', name: 'x' }] } })).toThrow()
    expect(() => parseArtManifest({ ...raw(), bosses: { '1': { file: '/a.svg', name: 'x' } } })).toThrow()
  })
})
