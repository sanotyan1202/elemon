import { describe, expect, it } from 'vitest'
import { appearLevels } from '../../src/core/habitat'
import { plainText } from '../../src/core/kanjiText'
import { parseStages } from '../../src/core/stages'
import {
  areaOf,
  baseStatsOf,
  DEFAULT_BOSS_STATS,
  DEFAULT_STATS,
  bossOf,
  creature,
  enemiesOf,
  evolveNoteOf,
  formArt,
  nameOf,
  parseArtManifest,
  pickEnemy,
  pairCountOf,
  pairOfStage,
  pairPool,
  pairsOfEnemy,
  pickStageEnemy,
  RARE_CHANCE,
  rareEnemyFor,
  stageEnemyPool,
  stagesOfPair,
  raresOf,
  variantsOf,
  zukanCreatures,
} from '../../src/core/art'
import { seededRng } from '../../src/core/random'
import manifestJson from '../../public/art/art-manifest.json'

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
      // 1〜2文で みじかく（印 `{漢字|よみ}` を よみに もどした 長さ）
      expect(plainText(c.description!).length, c.id).toBeLessThanOrEqual(60)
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

  describe('starter-exclusive rares', () => {
    const ex = (id: string, starter: string, rareGrades: number[]) => ({
      id,
      name: id,
      kind: 'enemy',
      grade: Math.min(...rareGrades),
      exclusiveTo: starter,
      rareGrades,
      forms: [`generated/${id}-1.webp`],
    })
    const withRares = () => {
      const r = raw()
      r.creatures.push(
        ex('ex-seiryu-1', 'seiryu', [1, 2]),
        ex('ex-seiryu-2', 'seiryu', [3]),
        ex('ex-byakko-1', 'byakko', [1, 2]),
        { id: 'g1-boss-s1', name: 'v', kind: 'boss', grade: 1, variantOf: 'g1-boss', forms: ['v.svg'] },
      )
      return r
    }

    it('parses exclusiveTo and rareGrades', () => {
      const m = parseArtManifest(withRares())
      expect(creature(m, 'ex-seiryu-1')).toMatchObject({ exclusiveTo: 'seiryu', rareGrades: [1, 2], grade: 1, kind: 'enemy' })
      expect('exclusiveTo' in creature(m, 'g1-01')!).toBe(false)
      expect('rareGrades' in creature(m, 'g1-01')!).toBe(false)
    })

    it('rejects malformed exclusives', () => {
      const bad = (extra: any) => () => {
        const r = raw()
        r.creatures.push({ ...ex('x', 'seiryu', [1]), ...extra })
        return parseArtManifest(r)
      }
      expect(bad({})).not.toThrow()
      expect(bad({ exclusiveTo: 'g1-01' })).toThrow(/exclusiveTo/)
      expect(bad({ exclusiveTo: 'nope' })).toThrow(/exclusiveTo/)
      expect(bad({ exclusiveTo: 3 })).toThrow(/exclusiveTo/)
      expect(bad({ rareGrades: undefined })).toThrow(/rareGrades/)
      expect(bad({ rareGrades: [] })).toThrow(/rareGrades/)
      expect(bad({ rareGrades: [0] })).toThrow(/rareGrades/)
      expect(bad({ rareGrades: [7] })).toThrow(/rareGrades/)
      expect(bad({ rareGrades: [1.5] })).toThrow(/rareGrades/)
      expect(bad({ rareGrades: [1, 1] })).toThrow(/rareGrades/)
      expect(bad({ rareGrades: '1' })).toThrow(/rareGrades/)
      // grade は rareGrades の いちばん小さい学年
      expect(bad({ rareGrades: [2, 3], grade: 3 })).toThrow(/grade/)
      expect(bad({ kind: 'boss' })).toThrow(/exclusiveTo/)
      // rareGrades だけ（exclusiveTo なし）は だめ
      expect(bad({ exclusiveTo: undefined })).toThrow(/rareGrades/)
    })

    it('exclusives never show up in the normal pools', () => {
      const m = parseArtManifest(withRares())
      expect(enemiesOf(m, 1).map((c) => c.id)).toEqual(['g1-01', 'g1-02', 'g1-03'])
      expect(enemiesOf(m, 3)).toEqual([])
      expect(bossOf(m, 1)!.id).toBe('g1-boss')
      for (let seed = 0; seed < 50; seed++) expect(pickEnemy(m, 1, seededRng(seed))!.exclusiveTo).toBeUndefined()
    })

    it('rareEnemyFor picks the exclusive of that starter and grade', () => {
      const m = parseArtManifest(withRares())
      expect(rareEnemyFor(m, 'seiryu', 1)!.id).toBe('ex-seiryu-1')
      expect(rareEnemyFor(m, 'seiryu', 2)!.id).toBe('ex-seiryu-1')
      expect(rareEnemyFor(m, 'seiryu', 3)!.id).toBe('ex-seiryu-2')
      expect(rareEnemyFor(m, 'seiryu', 4)).toBeNull()
      expect(rareEnemyFor(m, 'byakko', 2)!.id).toBe('ex-byakko-1')
      expect(rareEnemyFor(m, 'byakko', 3)).toBeNull()
      expect(rareEnemyFor(m, 'suzaku', 1)).toBeNull()
    })

    it('pickStageEnemy: rare below RARE_CHANCE when an exclusive exists, else a normal enemy', () => {
      const m = parseArtManifest(withRares())
      expect(RARE_CHANCE).toBe(0.05)
      // 1回目の rng が レア判定、2回目が ふつうの敵えらび
      const seq = (...xs: number[]) => {
        let i = 0
        return () => xs[i++ % xs.length]
      }
      expect(pickStageEnemy(m, 1, 'seiryu', seq(0))).toEqual({ creature: creature(m, 'ex-seiryu-1'), rare: true })
      expect(pickStageEnemy(m, 1, 'seiryu', seq(0.0499))).toMatchObject({ rare: true })
      const normal = pickStageEnemy(m, 1, 'seiryu', seq(0.05, 0))
      expect(normal).toEqual({ creature: creature(m, 'g1-01'), rare: false })
      // 他の子の とくべつな子は 出ない
      expect(pickStageEnemy(m, 1, 'suzaku', seq(0, 0))).toEqual({ creature: creature(m, 'g1-01'), rare: false })
      expect(pickStageEnemy(m, 3, 'seiryu', seq(0.02))).toEqual({ creature: creature(m, 'ex-seiryu-2'), rare: true })
      // ふつうの敵が いない学年で レアを はずしたら null
      expect(pickStageEnemy(m, 3, 'seiryu', seq(0.5, 0))).toEqual({ creature: null, rare: false })
      // だいたい 5%
      const rng = seededRng(42)
      let rares = 0
      for (let i = 0; i < 5000; i++) if (pickStageEnemy(m, 1, 'seiryu', rng).rare) rares++
      expect(rares / 5000).toBeGreaterThan(0.035)
      expect(rares / 5000).toBeLessThan(0.065)
    })

    it('zukanCreatures lists every creature, including all starters’ exclusives; raresOf groups them', () => {
      const m = parseArtManifest(withRares())
      const normal = ['seiryu', 'byakko', 'suzaku', 'g1-01', 'g1-02', 'g1-03', 'g2-01', 'g1-boss']
      expect(zukanCreatures(m).map((c) => c.id)).toEqual([...normal, 'ex-seiryu-1', 'ex-seiryu-2', 'ex-byakko-1', 'g1-boss-s1'])
      expect(raresOf(m, 'seiryu').map((c) => c.id)).toEqual(['ex-seiryu-1', 'ex-seiryu-2'])
      expect(raresOf(m, 'byakko').map((c) => c.id)).toEqual(['ex-byakko-1'])
      expect(raresOf(m, 'suzaku')).toEqual([])
      // バトルに 出るのは じぶんの子の レアだけ（かわらない）
      expect(rareEnemyFor(m, 'suzaku', 1)).toBeNull()
    })

    it('parses common rares (rare: true, no exclusiveTo) and rejects malformed ones', () => {
      // withRares() の とくべつな子は ワールド1〜3 なので、みんなの レアは ワールド4
      const common = (extra: any = {}) => ({ id: 'rare-g4', name: 'c', kind: 'enemy', grade: 4, rare: true, rareGrades: [4], forms: ['c.webp'], ...extra })
      const r = withRares()
      r.creatures.push(common())
      const m = parseArtManifest(r)
      expect(creature(m, 'rare-g4')).toMatchObject({ rare: true, rareGrades: [4], grade: 4 })
      expect('exclusiveTo' in creature(m, 'rare-g4')!).toBe(false)
      // とくべつな子も rare に なる。ふつうの子は ならない
      expect(creature(m, 'ex-seiryu-1')!.rare).toBe(true)
      expect('rare' in creature(m, 'g1-01')!).toBe(false)
      const bad = (extra: any) => () => {
        const b = raw()
        b.creatures.push(common(extra))
        return parseArtManifest(b)
      }
      expect(bad({})).not.toThrow()
      expect(bad({ rare: false })).toThrow(/rare/)
      expect(bad({ rare: 'yes' })).toThrow(/rare/)
      expect(bad({ kind: 'boss' })).toThrow(/rare/)
      expect(bad({ rareGrades: undefined })).toThrow(/rareGrades/)
      expect(bad({ rareGrades: [3] })).toThrow(/grade/)
      // ひとつの ワールドに 2しゅるいは だめ（その子の とくべつな子と みんなの レアが かさなる ときも）
      const two = withRares()
      two.creatures.push(common({ grade: 1, rareGrades: [1] }))
      expect(() => parseArtManifest(two)).toThrow(/more than one rare/)
      const twoCommon = raw()
      twoCommon.creatures.push(common(), common({ id: 'rare-g4b' }))
      expect(() => parseArtManifest(twoCommon)).toThrow(/more than one rare/)
    })

    it('common rares appear for every starter (and without one); never in the normal pools', () => {
      const r = withRares()
      r.creatures.push(
        enemy('g4-01', 4),
        { id: 'rare-g4', name: 'c', kind: 'enemy', grade: 4, rare: true, rareGrades: [4], forms: ['c.webp'] },
      )
      const m = parseArtManifest(r)
      for (const s of ['seiryu', 'byakko', 'suzaku', null] as const) expect(rareEnemyFor(m, s, 4)?.id).toBe('rare-g4')
      expect(rareEnemyFor(m, null, 1)).toBeNull()
      expect(enemiesOf(m, 4).map((c) => c.id)).toEqual(['g4-01'])
      const seq = (...xs: number[]) => {
        let i = 0
        return () => xs[i++ % xs.length]
      }
      expect(pickStageEnemy(m, 4, 'suzaku', seq(0))).toEqual({ creature: creature(m, 'rare-g4'), rare: true })
      expect(pickStageEnemy(m, 4, null, seq(0.01))).toEqual({ creature: creature(m, 'rare-g4'), rare: true })
      expect(pickStageEnemy(m, 4, 'seiryu', seq(0.05, 0))).toEqual({ creature: creature(m, 'g4-01'), rare: false })
      // ずかん: みんなの レアは raresOf(null)、とくべつな子には 入らない
      expect(raresOf(m, null).map((c) => c.id)).toEqual(['rare-g4'])
      expect(raresOf(m, 'seiryu').map((c) => c.id)).toEqual(['ex-seiryu-1', 'ex-seiryu-2'])
    })

    it('real data: per world, the starter’s own rare in 1/3/5 and the common one in 2/4/6', () => {
      const real = parseArtManifest(manifestJson)
      const seq = (...xs: number[]) => {
        let i = 0
        return () => xs[i++ % xs.length]
      }
      for (const s of ['seiryu', 'byakko', 'suzaku'] as const) {
        for (const g of [1, 2, 3, 4, 5, 6] as const) {
          const want = g % 2 === 1 ? `ex-${s}-${(g + 1) / 2}` : `rare-g${g}`
          expect(pickStageEnemy(real, g, s, seq(0)).creature?.id, `${s} world ${g}`).toBe(want)
          expect(pickStageEnemy(real, g, s, seq(0.05, 0)).rare).toBe(false)
        }
      }
      expect(raresOf(real, null).map((c) => c.id)).toEqual(['rare-g2', 'rare-g4', 'rare-g6'])
    })

    it('parses an optional #rrggbb tint', () => {
      const r = withRares()
      const i = r.creatures.findIndex((c: { id: string }) => c.id === 'g1-boss-s1')
      r.creatures[i] = { ...r.creatures[i], tint: '#4fc3f7' }
      expect(creature(parseArtManifest(r), 'g1-boss-s1')!.tint).toBe('#4fc3f7')
      expect(creature(parseArtManifest(withRares()), 'g1-boss-s1')!.tint).toBeUndefined()
      r.creatures[i] = { ...r.creatures[i], tint: 'blue' }
      expect(() => parseArtManifest(r)).toThrow(/tint/)
    })
  })

  it('parses optional stats; baseStatsOf falls back by kind', () => {
    const r = raw()
    r.creatures[3] = { ...r.creatures[3], stats: { atk: 9, hp: 110 } }
    const m = parseArtManifest(r)
    expect(creature(m, 'g1-01')!.stats).toEqual({ atk: 9, hp: 110 })
    expect(baseStatsOf(creature(m, 'g1-01'))).toEqual({ atk: 9, hp: 110 })
    expect(baseStatsOf(creature(m, 'g1-02'))).toEqual(DEFAULT_STATS)
    expect(baseStatsOf(creature(m, 'g1-boss'))).toEqual(DEFAULT_BOSS_STATS)
    expect(baseStatsOf(null)).toEqual(DEFAULT_STATS)
    for (const bad of [{ atk: 0, hp: 10 }, { atk: 1.5, hp: 10 }, { atk: 3 }, 'x']) {
      const b = raw()
      b.creatures[3] = { ...b.creatures[3], stats: bad }
      expect(() => parseArtManifest(b)).toThrow(/stats/)
    }
  })

  it('the real manifest gives stats to every creature, within a sane band', async () => {
    const { readFileSync } = await import('node:fs')
    const m = parseArtManifest(JSON.parse(readFileSync('public/art/art-manifest.json', 'utf8')))
    for (const c of m.creatures) {
      expect(c.stats, c.id).toBeDefined()
      const s = c.stats!
      const boss = c.kind === 'boss'
      expect(s.atk, c.id).toBeGreaterThanOrEqual(boss ? 11 : 8)
      expect(s.atk, c.id).toBeLessThanOrEqual(boss ? 14 : 12)
      expect(s.hp, c.id).toBeGreaterThanOrEqual(boss ? 120 : 85)
      expect(s.hp, c.id).toBeLessThanOrEqual(boss ? 145 : 120)
      // いろちがいは もとの ボスと 同じ
      if (c.variantOf) expect(s).toEqual(creature(m, c.variantOf)!.stats)
    }
  })

  it('parses optional evolveAt (forms - 1 increasing levels 2-99)', () => {
    const r = raw()
    r.creatures[0] = { ...r.creatures[0], evolveAt: [12, 30] }
    r.creatures[3] = { ...r.creatures[3], forms: ['a.svg', 'b.svg'], evolveAt: [24] }
    const m = parseArtManifest(r)
    expect(creature(m, 'seiryu')!.evolveAt).toEqual([12, 30])
    expect(creature(m, 'g1-01')!.evolveAt).toEqual([24])
    expect('evolveAt' in creature(m, 'g1-02')!).toBe(false)
    for (const bad of [[12], [12, 30, 40], [30, 12], [12, 12], [1, 20], [12, 100], [12.5, 30], 'x', [null, 30]]) {
      const b = raw()
      b.creatures[0] = { ...b.creatures[0], evolveAt: bad }
      expect(() => parseArtManifest(b), JSON.stringify(bad)).toThrow(/evolveAt/)
    }
  })

  it('parses optional evolveNotes (forms - 1 non-empty strings)', () => {
    const r = raw()
    r.creatures[0] = { ...r.creatures[0], evolveNotes: ['つのが はえた！', 'つばさが はえた！'] }
    const m = parseArtManifest(r)
    const s = creature(m, 'seiryu')!
    expect(s.evolveNotes).toEqual(['つのが はえた！', 'つばさが はえた！'])
    expect(evolveNoteOf(s, 1)).toBeNull()
    expect(evolveNoteOf(s, 2)).toBe('つのが はえた！')
    expect(evolveNoteOf(s, 3)).toBe('つばさが はえた！')
    expect('evolveNotes' in creature(m, 'g1-02')!).toBe(false)
    expect(evolveNoteOf(creature(m, 'g1-02')!, 2)).toBeNull()
    for (const bad of [['a'], ['a', 'b', 'c'], ['a', ''], ['a', '  '], ['a', 3], 'x']) {
      const b = raw()
      b.creatures[0] = { ...b.creatures[0], evolveNotes: bad }
      expect(() => parseArtManifest(b), JSON.stringify(bad)).toThrow(/evolveNotes/)
    }
  })

  it('parses optional formNames (forms - 1 non-empty strings); each form shows its own name', () => {
    const r = raw()
    r.creatures[0] = { ...r.creatures[0], formNames: ['あおりゅう', 'おおりゅう'] }
    const m = parseArtManifest(r)
    const s = creature(m, 'seiryu')!
    expect(nameOf(s, 1)).toBe('seiryu')
    expect(nameOf(s, 2)).toBe('あおりゅう')
    expect(nameOf(s, 3)).toBe('おおりゅう')
    expect(nameOf(s, 9)).toBe('おおりゅう')
    expect(formArt(s, 2)).toEqual({ src: 'art/monsters/seiryu-2.svg', name: 'あおりゅう' })
    // formNames が ない子は どの すがたも name
    expect(formArt(creature(m, 'g1-02')!, 3).name).toBe('g1-02')
    for (const bad of [['a'], ['a', 'b', 'c'], ['a', ''], ['a', 3], 'x']) {
      const b = raw()
      b.creatures[0] = { ...b.creatures[0], formNames: bad }
      expect(() => parseArtManifest(b), JSON.stringify(bad)).toThrow(/formNames/)
    }
  })

  it('a shiny variant takes its boss form names plus its own suffix', () => {
    const r = raw()
    r.creatures[7] = { ...r.creatures[7], formNames: ['おおボス', 'だいボス'] }
    r.creatures.push({ id: 'g1-boss-s1', name: 'ボス・ひかり', kind: 'boss', grade: 1, variantOf: 'g1-boss', forms: ['a.svg', 'b.svg', 'c.svg'] })
    const m = parseArtManifest(r)
    expect(creature(m, 'g1-boss-s1')!.formNames).toEqual(['おおボス・ひかり', 'だいボス・ひかり'])
    expect(formArt(creature(m, 'g1-boss-s1')!, 3).name).toBe('だいボス・ひかり')
  })

  it('the real manifest names every evolved form, and no two forms share a name', async () => {
    const { readFileSync } = await import('node:fs')
    const m = parseArtManifest(JSON.parse(readFileSync('public/art/art-manifest.json', 'utf8')))
    const all = m.creatures.flatMap((c) => [c.name, ...(c.formNames ?? [])])
    expect(new Set(all).size).toBe(all.length)
    for (const c of m.creatures) {
      if (c.forms.length === 1) continue
      expect(c.formNames, c.id).toHaveLength(c.forms.length - 1)
      for (const n of c.formNames!) {
        expect(n, c.id).toMatch(/^[ぁ-んァ-ヶー・]+$/)
        expect(n.length, `${c.id}: ${n}`).toBeLessThanOrEqual(c.variantOf ? 13 : 9)
      }
    }
  })

  it('the real manifest describes every evolution step (variants follow their boss)', async () => {
    const { readFileSync } = await import('node:fs')
    const m = parseArtManifest(JSON.parse(readFileSync('public/art/art-manifest.json', 'utf8')))
    let steps = 0
    for (const c of m.creatures) {
      if (c.forms.length === 1) {
        expect(c.evolveNotes ?? [], c.id).toEqual([])
        continue
      }
      expect(c.evolveNotes, c.id).toHaveLength(c.forms.length - 1)
      for (const n of c.evolveNotes!) {
        expect(n.trim().length, c.id).toBeGreaterThan(0)
        // 子ども向けの みじかい ことば
        expect(plainText(n).length, `${c.id}: ${n}`).toBeLessThanOrEqual(40)
      }
      if (c.variantOf) expect(c.evolveNotes).toEqual(creature(m, c.variantOf)!.evolveNotes)
      steps += c.forms.length - 1
    }
    expect(steps).toBeGreaterThan(100)
  })

  it('the real manifest gives every multi-form creature its own evolution levels', async () => {
    const { readFileSync } = await import('node:fs')
    const m = parseArtManifest(JSON.parse(readFileSync('public/art/art-manifest.json', 'utf8')))
    const stages = parseStages(JSON.parse(readFileSync('public/data/stages.json', 'utf8')))
    const at = new Set<string>()
    for (const c of m.creatures) {
      if (c.forms.length === 1) {
        expect(c.evolveAt ?? [], c.id).toEqual([])
        continue
      }
      expect(c.evolveAt, c.id).toBeDefined()
      const e = c.evolveAt!
      at.add(e.join(','))
      if (c.kind === 'starter') {
        // さいしょの子は はやめ（あいぼうが すぐ しんかする）
        expect(e[0], c.id).toBeGreaterThanOrEqual(10)
        expect(e[0], c.id).toBeLessThanOrEqual(14)
        expect(e[1], c.id).toBeGreaterThanOrEqual(26)
        expect(e[1], c.id).toBeLessThanOrEqual(32)
      } else {
        // 敵として 出る いちばん 高い レベルより あとで しんかする（つかまえた ときは かならず さいしょの すがた）
        const top = appearLevels(m, stages, c)!.max
        if (c.forms.length === 3) {
          expect(e[0] - top, c.id).toBeGreaterThanOrEqual(3)
          expect(e[0] - top, c.id).toBeLessThanOrEqual(11)
          expect(e[1] - top, c.id).toBeGreaterThanOrEqual(11)
          expect(e[1] - top, c.id).toBeLessThanOrEqual(24)
          expect(e[1] - e[0], c.id).toBeGreaterThanOrEqual(7)
        } else {
          // 1かいしか しんかしない子は おそめ
          expect(e[0] - top, c.id).toBeGreaterThanOrEqual(11)
          expect(e[0] - top, c.id).toBeLessThanOrEqual(21)
        }
      }
      // いろちがいは もとの ボスと 同じ
      if (c.variantOf) expect(e).toEqual(creature(m, c.variantOf)!.evolveAt)
    }
    // モンスターごとに ちがう（みんな 同じでは ない）
    expect(at.size).toBeGreaterThan(10)
  })

  describe('stage pairs (enemies shared by two neighbouring stages)', () => {
    const range = (n: number) => Array.from({ length: n }, (_, i) => i)

    it('groups stages two by two from the front (the last pair may be single)', () => {
      expect(pairCountOf(8)).toBe(4)
      expect(pairCountOf(16)).toBe(8)
      expect(pairCountOf(19)).toBe(10)
      expect(pairCountOf(20)).toBe(10)
      expect(pairCountOf(0)).toBe(1)
      expect(range(5).map(pairOfStage)).toEqual([0, 0, 1, 1, 2])
      expect(stagesOfPair(0, 8)).toEqual([0, 1])
      expect(stagesOfPair(3, 8)).toEqual([6, 7])
      expect(stagesOfPair(9, 19)).toEqual([18])
    })

    it.each([
      [10, 4],
      [20, 8],
      [25, 10],
      [11, 5],
      [40, 10],
    ])('%i enemies over %i pairs: split in order, sizes differ by at most 1, each enemy once', (n, p) => {
      const list = range(n)
      const pools = range(p).map((i) => pairPool(list, i, p))
      expect(pools.flat()).toEqual(list)
      const sizes = pools.map((x) => x.length)
      expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1)
      if (n >= 2 * p && n <= 3 * p) for (const s of sizes) expect([2, 3]).toContain(s)
    })

    it('real counts: 10 → 2-3 per pair over 4 pairs, 20 over 8, 25 over 10', () => {
      expect(range(4).map((i) => pairPool(range(10), i, 4).length)).toEqual([2, 3, 2, 3])
      expect(range(8).map((i) => pairPool(range(20), i, 8).length)).toEqual([2, 3, 2, 3, 2, 3, 2, 3])
      expect(range(10).map((i) => pairPool(range(25), i, 10).length)).toEqual([2, 3, 2, 3, 2, 3, 2, 3, 2, 3])
    })

    it('with fewer enemies than 2 × pairs, cycles so every pair gets 2 (or 1 if only one enemy)', () => {
      const pools = range(4).map((i) => pairPool(range(5), i, 4))
      expect(pools).toEqual([
        [0, 1],
        [2, 3],
        [4, 0],
        [1, 2],
      ])
      expect(range(3).map((i) => pairPool([7], i, 3))).toEqual([[7], [7], [7]])
      expect(pairPool([], 0, 4)).toEqual([])
      // 同じ 入力なら いつも 同じ（データは いらない）
      expect(pairPool(range(25), 6, 10)).toEqual(pairPool(range(25), 6, 10))
      // はみ出した くみは 端に まるめる
      expect(pairPool(range(10), 9, 4)).toEqual(pairPool(range(10), 3, 4))
    })

    it('stageEnemyPool: both stages of a pair share the pool; pickStageEnemy picks within it', () => {
      const real = parseArtManifest(manifestJson)
      const ids = (cs: { id: string }[]) => cs.map((c) => c.id)
      const all = enemiesOf(real, 1)
      expect(ids(stageEnemyPool(real, 1, 0, 8))).toEqual(ids(stageEnemyPool(real, 1, 1, 8)))
      expect(ids(stageEnemyPool(real, 1, 2, 8))).not.toEqual(ids(stageEnemyPool(real, 1, 1, 8)))
      // くみを ぜんぶ あわせると 学年の 敵 ぜんぶ（対応表の じゅん）
      const joined = range(4).flatMap((p) => ids(stageEnemyPool(real, 1, p * 2, 8)))
      expect(joined).toEqual(ids(all))
      const pool = stageEnemyPool(real, 1, 4, 8)
      const seen = new Set<string>()
      for (let seed = 0; seed < 200; seed++) seen.add(pickStageEnemy(real, 1, 'suzaku', seededRng(seed), pool).creature!.id)
      const rare = rareEnemyFor(real, 'suzaku', 1)
      expect([...seen].filter((id) => id !== rare?.id).sort()).toEqual(ids(pool).sort())
      // 最初の子が わからなければ レアは 出ない
      for (let seed = 0; seed < 100; seed++) expect(pickStageEnemy(real, 1, null, seededRng(seed), pool).rare).toBe(false)
    })

    it('pairsOfEnemy lists the pairs an enemy appears in', () => {
      const m = parseArtManifest(raw())
      // 3匹 ÷ 2くみ（4ステージ）→ 2匹ずつ くばる: [g1-01,g1-02] [g1-03,g1-01]
      expect(pairsOfEnemy(m, creature(m, 'g1-01')!, 4)).toEqual([0, 1])
      expect(pairsOfEnemy(m, creature(m, 'g1-03')!, 4)).toEqual([1])
      expect(pairsOfEnemy(m, creature(m, 'g1-boss')!, 4)).toEqual([])
      expect(pairsOfEnemy(m, creature(m, 'seiryu')!, 4)).toEqual([])
    })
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
