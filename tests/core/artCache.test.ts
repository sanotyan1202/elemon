import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseArtManifest, rareEnemyFor } from '../../src/core/art'
import { battleArtUrls, createArtWarmer, creatureArtUrls, gradeArtUrls, waitAtMost } from '../../src/core/artCache'

const raw = JSON.parse(readFileSync('public/art/art-manifest.json', 'utf8'))
const m = parseArtManifest(raw)
const formsOf = (id: string) => m.byId.get(id)!.forms

describe('gradeArtUrls', () => {
  it('has the grade enemies, boss, variants, the starter rare and the backgrounds', () => {
    const urls = gradeArtUrls(m, 1, 'seiryu')
    for (const id of ['g1-01', 'g1-06', 'g1-10', 'g1-boss', 'g1-boss-s1', 'g1-boss-s2', 'ex-seiryu-1']) {
      for (const f of formsOf(id)) expect(urls).toContain(f)
    }
    expect(urls).toContain('art/bg/map-1.webp')
    expect(urls).toContain('art/bg/battle-1.webp')
    // ほかの子の レア・ほかの学年は 入れない
    expect(urls.some((u) => u.includes('ex-byakko') || u.includes('ex-suzaku'))).toBe(false)
    expect(urls.some((u) => u.includes('/g2-') || u.includes('bg/map-2') || u.includes('bg/battle-2'))).toBe(false)
    expect(new Set(urls).size).toBe(urls.length)
  })

  it('picks the one rare of that world: the starter’s own in 1/3/5, the common one in 2/4/6', () => {
    for (const g of [1, 2, 3, 4, 5, 6] as const) {
      const rare = rareEnemyFor(m, 'byakko', g)!
      expect(rare.id, `grade ${g}`).toBe(g % 2 === 1 ? `ex-byakko-${(g + 1) / 2}` : `rare-g${g}`)
      const rares = gradeArtUrls(m, g, 'byakko').filter((u) => u.includes('/ex-') || u.includes('/rare-'))
      expect(rares, `grade ${g}`).toEqual(rare.forms)
    }
    expect(gradeArtUrls(m, 3, 'byakko')).toEqual(expect.arrayContaining(formsOf('ex-byakko-2')))
    // 最初の子が わからなければ とくべつな子は 入らない（みんなの レアは 入る）
    expect(gradeArtUrls(m, 1, null).some((u) => u.includes('ex-'))).toBe(false)
    expect(gradeArtUrls(m, 2, null)).toEqual(expect.arrayContaining(formsOf('rare-g2')))
  })

  it('battleArtUrls: first forms of the candidates and the battle background', () => {
    const urls = battleArtUrls(m, 2, [m.byId.get('g2-01')!, null, m.byId.get('g2-08')!])
    expect(urls).toEqual(['art/generated/g2-01-1.webp', 'art/generated/g2-08-1.webp', 'art/bg/battle-2.webp'])
  })

  it('creatureArtUrls: every form of the owned ones, unknown ids ignored', () => {
    expect(creatureArtUrls(m, ['g1-06', 'nope'])).toEqual(formsOf('g1-06'))
  })
})

describe('createArtWarmer', () => {
  const deferred = () => {
    let resolve!: () => void
    let reject!: (e: unknown) => void
    const promise = new Promise<void>((res, rej) => {
      resolve = res
      reject = rej
    })
    return { promise, resolve, reject }
  }

  it('fetches each url once, at most `concurrency` at a time', async () => {
    const calls: string[] = []
    const pending = new Map<string, ReturnType<typeof deferred>>()
    const w = createArtWarmer((u) => {
      calls.push(u)
      const d = deferred()
      pending.set(u, d)
      return d.promise
    }, 2)
    const done = w.warm(['a', 'b', 'c', 'a'])
    void w.warm(['b'])
    expect(calls).toEqual(['a', 'b'])
    pending.get('a')!.resolve()
    await Promise.resolve()
    await new Promise((r) => setTimeout(r, 0))
    expect(calls).toEqual(['a', 'b', 'c'])
    pending.get('b')!.resolve()
    pending.get('c')!.resolve()
    await done
    await w.warm(['a', 'c'])
    expect(calls).toEqual(['a', 'b', 'c'])
  })

  it('puts `first` urls ahead of the queue and retries failed ones later', async () => {
    const calls: string[] = []
    let fail = true
    const w = createArtWarmer(async (u) => {
      calls.push(u)
      if (u === 'x' && fail) throw new Error('offline')
    }, 1)
    const all = w.warm(['x', 'p', 'q', 'r'])
    const battle = w.warm(['r'], { first: true })
    await Promise.all([all, battle])
    expect(calls).toEqual(['x', 'r', 'p', 'q'])
    fail = false
    await w.warm(['x'])
    expect(calls).toEqual(['x', 'r', 'p', 'q', 'x'])
  })
})

describe('waitAtMost', () => {
  it('stops waiting after the limit, and ends early when done', async () => {
    const t0 = Date.now()
    await waitAtMost(new Promise(() => {}), 30)
    expect(Date.now() - t0).toBeGreaterThanOrEqual(25)
    await waitAtMost(Promise.reject(new Error('x')), 10_000)
  })
})
