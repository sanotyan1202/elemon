import { afterEach, describe, expect, it, vi } from 'vitest'
import Dexie from 'dexie'
import { createMemoryStore, DEFAULT_SOUND, openStore, type Store, type TestRecord } from '../../src/storage/db'

let n = 0
const uniqueName = () => `kanzy-test-${Date.now()}-${n++}`

const rec = (at: number): TestRecord => ({
  at,
  grade: 1,
  type: 'read',
  score: 1,
  max: 2,
  items: [{ questionId: 'q1', char: '日', correct: true }],
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('openStore (IndexedDB)', () => {
  it('records wrong then right and reports weakness 0.5', async () => {
    const store = await openStore(uniqueName())
    expect(store.available).toBe(true)
    await store.recordAnswer('q1', '日', 'read', false, 1000)
    await store.recordAnswer('q1', '日', 'read', true, 2000)
    const stat = (await store.getStats(['q1', 'missing'])).get('q1')
    expect(stat).toMatchObject({ wrong: 1, right: 1, weakness: 0.5, lastCorrect: true, lastAt: 2000 })
    expect((await store.getStats(['missing'])).size).toBe(0)
  })

  it('lists test records newest first', async () => {
    const store = await openStore(uniqueName())
    await store.saveTestRecord(rec(100))
    await store.saveTestRecord(rec(200))
    const list = await store.listTestRecords()
    expect(list.map((r) => r.at)).toEqual([200, 100])
  })

  it('keeps both updates for concurrent recordAnswer on the same id', async () => {
    const store = await openStore(uniqueName())
    await Promise.all([store.recordAnswer('q1', '日', 'read', false, 1), store.recordAnswer('q1', '日', 'read', false, 2)])
    expect((await store.getStats(['q1'])).get('q1')?.wrong).toBe(2)
  })
})

describe('allStats', () => {
  it('returns every stat with its type (IndexedDB)', async () => {
    const store = await openStore(uniqueName())
    expect(await store.allStats()).toEqual([])
    await store.recordAnswer('a:read', '日', 'read', true, 1)
    await store.recordAnswer('b:write', '月', 'write', false, 2)
    const all = await store.allStats()
    expect(all.map((s) => [s.id, s.char, s.type]).sort()).toEqual([
      ['a:read', '日', 'read'],
      ['b:write', '月', 'write'],
    ])
  })

  it('returns every stat (memory fallback)', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new Error('blocked')
    })
    const store = await openStore(uniqueName())
    await store.recordAnswer('a:read', '日', 'read', true, 1)
    expect((await store.allStats()).map((s) => s.id)).toEqual(['a:read'])
  })
})

describe('openStore (open timeout)', () => {
  it('falls back to memory when open() never resolves', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    // 応答のないリクエストを返す（success/error が一切発火しない）
    vi.spyOn(indexedDB, 'open').mockImplementation(() => ({}) as IDBOpenDBRequest)
    const store = await openStore(uniqueName(), 30)
    expect(store.available).toBe(false)
    expect(warn).toHaveBeenCalled()
    await store.recordAnswer('q1', '日', 'read', false, 1)
    expect((await store.getStats(['q1'])).get('q1')?.wrong).toBe(1)
  })
})

describe('openStore (persistent storage)', () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'storage')
  })

  it('requests persist() without blocking, even if it rejects', async () => {
    const persist = vi.fn(() => Promise.reject(new Error('denied')))
    Object.defineProperty(navigator, 'storage', { value: { persist }, configurable: true })
    const store = await openStore(uniqueName())
    expect(store.available).toBe(true)
    expect(persist).toHaveBeenCalledTimes(1)
  })

  it('works when persist() throws synchronously', async () => {
    const persist = vi.fn(() => {
      throw new Error('boom')
    })
    Object.defineProperty(navigator, 'storage', { value: { persist }, configurable: true })
    expect((await openStore(uniqueName())).available).toBe(true)
  })
})

describe('openStore (IndexedDB unavailable)', () => {
  it('falls back when open succeeds but writes fail', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
      throw new Error('read-only')
    })
    const store = await openStore(uniqueName())
    expect(store.available).toBe(false)
    expect(warn).toHaveBeenCalled()
  })

  it('falls back to an in-memory store', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new Error('blocked')
    })
    const store = await openStore(uniqueName())
    expect(store.available).toBe(false)
    await store.recordAnswer('q1', '日', 'read', false, 1)
    await store.recordAnswer('q1', '日', 'read', true, 2)
    const stat = (await store.getStats(['q1'])).get('q1')
    expect(stat).toMatchObject({ wrong: 1, right: 1, weakness: 0.5 })
    await store.saveTestRecord(rec(1))
    await store.saveTestRecord(rec(2))
    expect((await store.listTestRecords()).map((r) => r.at)).toEqual([2, 1])
  })
})

describe.each([
  ['IndexedDB', async (): Promise<Store> => openStore(uniqueName())],
  ['memory', async (): Promise<Store> => createMemoryStore()],
])('profile (%s)', (_label, make) => {
  it('returns null before a monster is chosen and keeps the first choice', async () => {
    const store = await make()
    expect(await store.getMonster()).toBeNull()
    await store.chooseMonster('byakko', 1)
    const second = await store.chooseMonster('suzaku', 2)
    expect(second).toMatchObject({ species: 'byakko' })
    expect(await store.getMonster()).toMatchObject({ species: 'byakko', chosenAt: 1 })
    expect(await store.getCompanion()).toBe('byakko')
    expect((await store.allCreatures()).map((c) => c.id)).toEqual(['byakko'])
  })

  it('stores sound settings with defaults and clamps volume', async () => {
    const store = await make()
    expect(await store.getSound()).toEqual(DEFAULT_SOUND)
    await store.saveSound({ ...DEFAULT_SOUND, bgmVolume: 3, seVolume: -1, seOn: false })
    expect(await store.getSound()).toEqual({ ...DEFAULT_SOUND, bgmVolume: 1, seVolume: 0, seOn: false })
  })

  it('resetAll clears answers, tests and the monster', async () => {
    const store = await make()
    await store.recordAnswer('q1', '日', 'read', true, 1)
    await store.saveTestRecord(rec(1))
    await store.chooseMonster('suzaku', 1)
    await store.resetAll()
    expect(await store.allStats()).toEqual([])
    expect(await store.listTestRecords()).toEqual([])
    expect(await store.getMonster()).toBeNull()
  })
})

describe.each([
  ['IndexedDB', async (): Promise<Store> => openStore(uniqueName())],
  ['memory', async (): Promise<Store> => createMemoryStore()],
])('creatures (%s)', (_label, make) => {
  it('catches a creature the first time and counts duplicates with bonus exp', async () => {
    const store = await make()
    expect(await store.getCreature('x')).toBeNull()
    expect(await store.catchCreature('x', 50, 10)).toEqual({ first: true, count: 1, expBefore: 0, expAfter: 0 })
    expect(await store.catchCreature('x', 50, 20)).toEqual({ first: false, count: 2, expBefore: 0, expAfter: 50 })
    expect(await store.getCreature('x')).toEqual({ id: 'x', exp: 50, count: 2, firstCaughtAt: 10 })
    expect((await store.allCreatures()).map((c) => c.id)).toEqual(['x'])
  })

  it('catches at the enemy level (minExp); a duplicate below it is raised first, then gets the bonus', async () => {
    const store = await make()
    expect(await store.catchCreature('x', 50, 10, 1575)).toEqual({ first: true, count: 1, expBefore: 1575, expAfter: 1575 })
    expect(await store.getCreature('x')).toEqual({ id: 'x', exp: 1575, count: 1, firstCaughtAt: 10 })
    // すでに たかい ときは そのまま ボーナスだけ
    expect(await store.catchCreature('x', 50, 20, 1000)).toEqual({ first: false, count: 2, expBefore: 1575, expAfter: 1625 })
    // ひくい ときは 敵の レベルまで 上げてから ボーナス
    expect(await store.catchCreature('x', 50, 30, 3000)).toEqual({ first: false, count: 3, expBefore: 1625, expAfter: 3050 })
  })

  it('adds exp only to an existing creature', async () => {
    const store = await make()
    expect(await store.addExp('x', 30)).toEqual({ expBefore: 0, expAfter: 0 })
    expect(await store.getCreature('x')).toBeNull()
    await store.catchCreature('x', 0, 1)
    expect(await store.addExp('x', 30)).toEqual({ expBefore: 0, expAfter: 30 })
    expect(await store.addExp('x', 5)).toEqual({ expBefore: 30, expAfter: 35 })
  })

  it('remembers the companion', async () => {
    const store = await make()
    expect(await store.getCompanion()).toBeNull()
    await store.setCompanion('x')
    expect(await store.getCompanion()).toBe('x')
    await store.setCompanion('y')
    expect(await store.getCompanion()).toBe('y')
  })

  it('choosing a starter creates its creature and sets it as companion', async () => {
    const store = await make()
    await store.chooseMonster('byakko', 7)
    expect(await store.getCreature('byakko')).toEqual({ id: 'byakko', exp: 0, count: 1, firstCaughtAt: 7 })
    expect(await store.getCompanion()).toBe('byakko')
    await store.addExp('byakko', 20)
    expect((await store.getMonster())?.exp).toBe(20)
  })

  it('resetAll clears creatures and the companion', async () => {
    const store = await make()
    await store.chooseMonster('byakko', 7)
    await store.resetAll()
    expect(await store.allCreatures()).toEqual([])
    expect(await store.getCompanion()).toBeNull()
  })
})

describe.each([
  ['IndexedDB', async (): Promise<Store> => openStore(uniqueName())],
  ['memory', async (): Promise<Store> => createMemoryStore()],
])('stage progress (%s)', (_label, make) => {
  it('clears a stage only when both read and write have reached 100, once', async () => {
    const store = await make()
    expect(await store.recordStageTest('s1', 'read', 100, 10)).toEqual({ clearedNow: false })
    expect((await store.recordStageTest('s1', 'write', 90, 11)).clearedNow).toBe(false)
    expect(await store.recordStageTest('s1', 'write', 100, 12)).toEqual({ clearedNow: true })
    expect(await store.recordStageTest('s1', 'write', 100, 13)).toEqual({ clearedNow: false })
    expect((await store.getStageProgress(['s1'])).get('s1')).toMatchObject({ bestRead: 100, bestWrite: 100, clearedAt: 12 })
  })

  it('keeps the best scores', async () => {
    const store = await make()
    await store.recordStageTest('s1', 'read', 80, 1)
    await store.recordStageTest('s1', 'read', 60, 2)
    expect((await store.getStageProgress(['s1'])).get('s1')?.bestRead).toBe(80)
  })

  it('clears the boss only with all correct, once', async () => {
    const store = await make()
    expect(await store.recordBoss('b1', 8, 10, 5)).toEqual({ clearedNow: false })
    expect(await store.recordBoss('b1', 10, 10, 6)).toEqual({ clearedNow: true })
    expect(await store.recordBoss('b1', 10, 10, 7)).toEqual({ clearedNow: false })
    expect((await store.getStageProgress(['b1'])).get('b1')).toMatchObject({ bossBest: 10, clearedAt: 6 })
  })

  it('records progress without a monster', async () => {
    const store = await make()
    await store.recordStageTest('s1', 'read', 100, 1)
    expect(await store.recordStageTest('s1', 'write', 100, 2)).toEqual({ clearedNow: true })
    expect(await store.getMonster()).toBeNull()
  })

  it('stage and boss records no longer add exp', async () => {
    const store = await make()
    await store.chooseMonster('suzaku', 1)
    await store.recordStageTest('s1', 'read', 100, 1)
    await store.recordStageTest('s1', 'write', 100, 2)
    await store.recordBoss('b1', 10, 10, 3)
    expect((await store.getCreature('suzaku'))?.exp).toBe(0)
    expect((await store.getMonster())?.exp).toBe(0)
  })

  it('a mixed battle win sets both bests to 100 and clears the stage once; a loss clears nothing', async () => {
    const store = await make()
    expect(await store.recordStageBattle('s1', 0, 1)).toEqual({ clearedNow: false })
    expect((await store.getStageProgress(['s1'])).get('s1')).toMatchObject({ bestRead: 0, bestWrite: 0, clearedAt: null })
    expect(await store.recordStageBattle('s1', 100, 2)).toEqual({ clearedNow: true })
    expect(await store.recordStageBattle('s1', 0, 3)).toEqual({ clearedNow: false })
    expect((await store.getStageProgress(['s1'])).get('s1')).toMatchObject({ bestRead: 100, bestWrite: 100, bestPractice: 0, clearedAt: 2 })
  })

  it('a stage with only the old reading battle won is cleared by a mixed battle win; an old clear stays', async () => {
    const store = await make()
    await store.recordStageTest('s1', 'read', 100, 1)
    expect((await store.getStageProgress(['s1'])).get('s1')?.clearedAt).toBeNull()
    expect(await store.recordStageBattle('s1', 100, 2)).toEqual({ clearedNow: true })
    await store.recordStageTest('s2', 'read', 100, 1)
    await store.recordStageTest('s2', 'write', 100, 2)
    expect(await store.recordStageBattle('s2', 0, 3)).toEqual({ clearedNow: false })
    expect((await store.getStageProgress(['s2'])).get('s2')?.clearedAt).toBe(2)
  })

  it('resetAll clears stage progress', async () => {
    const store = await make()
    await store.recordStageBattle('s1', 0, 3)
    await store.resetAll()
    expect(await store.allStageProgress()).toEqual([])
  })
})

describe.each([
  ['IndexedDB', async (): Promise<Store> => openStore(uniqueName())],
  ['memory', async (): Promise<Store> => createMemoryStore()],
])('met creatures (%s)', (_label, make) => {
  it('records a creature once (keeps the first time) and queues a met: creatures row', async () => {
    const store = await make()
    expect(await store.allMet()).toEqual([])
    expect(await store.markMet('g1-01', 5)).toBe(true)
    expect(await store.markMet('g1-01', 9)).toBe(false)
    expect(await store.markMet('g1-boss', 7)).toBe(true)
    expect((await store.allMet()).sort((a, b) => a.at - b.at)).toEqual([
      { id: 'g1-01', at: 5 },
      { id: 'g1-boss', at: 7 },
    ])
    const rows = (await store.outboxEntries()).map((e) => [e.table, e.row])
    expect(rows).toEqual([
      ['creatures', { id: 'met:g1-01', exp: 0, count: 0, first_caught_at: 5 }],
      ['creatures', { id: 'met:g1-boss', exp: 0, count: 0, first_caught_at: 7 }],
    ])
    // なかまの 記録には まざらない
    expect(await store.allCreatures()).toEqual([])
  })

  it('remote met: rows go to the met records, not to the caught creatures', async () => {
    const store = await make()
    await store.markMet('g1-01', 5)
    await store.catchCreature('g1-02', 0, 6)
    await store.mergeRemote('creatures', [
      { id: 'met:g1-01', exp: 0, count: 0, first_caught_at: 3, user_id: 'u' },
      { id: 'met:g2-01', exp: 0, count: 0, first_caught_at: 4, user_id: 'u' },
      { id: 'g1-03', exp: 2, count: 1, first_caught_at: 8, user_id: 'u' },
    ])
    expect((await store.allMet()).sort((a, b) => a.at - b.at)).toEqual([
      { id: 'g1-01', at: 3 },
      { id: 'g2-01', at: 4 },
    ])
    expect((await store.allCreatures()).map((c) => c.id).sort()).toEqual(['g1-02', 'g1-03'])
  })

  it('resetAll clears the met records', async () => {
    const store = await make()
    await store.markMet('g1-01', 5)
    await store.resetAll()
    expect(await store.allMet()).toEqual([])
  })
})

describe('openStore (v7 upgrade)', () => {
  it('adds the met table and keeps the old records', async () => {
    const name = uniqueName()
    const old = new Dexie(name)
    old.version(6).stores({
      stats: 'id, char',
      tests: '++id, at, uid',
      profile: 'key',
      stageProgress: 'id',
      creatures: 'id',
      outbox: '++seq, [table+key]',
      deadletter: '++id',
    })
    await old.open()
    await old.table('creatures').put({ id: 'g1-01', exp: 3, count: 1, firstCaughtAt: 1 })
    old.close()
    const store = await openStore(name)
    expect(store.available).toBe(true)
    expect(await store.getCreature('g1-01')).toEqual({ id: 'g1-01', exp: 3, count: 1, firstCaughtAt: 1 })
    expect(await store.markMet('g1-02', 2)).toBe(true)
    expect(await store.allMet()).toEqual([{ id: 'g1-02', at: 2 }])
  })
})

describe('openStore (v2 upgrade)', () => {
  it('reads a v2 monster without exp as exp 0 and keeps v2 records', async () => {
    const name = uniqueName()
    const old = new Dexie(name)
    old.version(1).stores({ stats: 'id, char', tests: '++id, at' })
    old.version(2).stores({ stats: 'id, char', tests: '++id, at', profile: 'key' })
    await old.open()
    await old.table('profile').put({ key: 'monster', species: 'byakko', maxLearned: 12, chosenAt: 3 })
    await old.table('stats').put({ id: 'q1', char: '日', type: 'read', wrong: 1, right: 0, weakness: 1, lastCorrect: false, lastAt: 5 })
    await old.table('tests').add(rec(7))
    old.close()
    const store = await openStore(name)
    expect(store.available).toBe(true)
    expect(await store.getMonster()).toMatchObject({ species: 'byakko', maxLearned: 12, exp: 0 })
    expect((await store.allStats()).map((s) => s.id)).toEqual(['q1'])
    expect((await store.listTestRecords()).map((r) => r.at)).toEqual([7])
    expect(await store.allStageProgress()).toEqual([])
    await store.chooseMonster('suzaku', 1)
    expect(await store.recordStageTest('s', 'read', 100, 1)).toEqual({ clearedNow: false })
  })
})

describe('openStore (v3 upgrade)', () => {
  it('upgrades a v3 database: the chosen starter keeps its exp as a creature and becomes the companion', async () => {
    const name = uniqueName()
    const old = new Dexie(name)
    old.version(1).stores({ stats: 'id, char', tests: '++id, at' })
    old.version(2).stores({ stats: 'id, char', tests: '++id, at', profile: 'key' })
    old.version(3).stores({ stats: 'id, char', tests: '++id, at', profile: 'key', stageProgress: 'id' })
    await old.open()
    await old.table('profile').put({ key: 'monster', species: 'suzaku', maxLearned: 0, chosenAt: 9, exp: 340 })
    old.close()
    const store = await openStore(name)
    expect(store.available).toBe(true)
    expect(await store.allCreatures()).toEqual([{ id: 'suzaku', exp: 340, count: 1, firstCaughtAt: 9 }])
    expect(await store.getCompanion()).toBe('suzaku')
    expect(await store.getMonster()).toMatchObject({ species: 'suzaku', exp: 340 })
  })

  it('upgrades a v3 database without a monster to an empty collection', async () => {
    const name = uniqueName()
    const old = new Dexie(name)
    old.version(3).stores({ stats: 'id, char', tests: '++id, at', profile: 'key', stageProgress: 'id' })
    await old.open()
    old.close()
    const store = await openStore(name)
    expect(await store.allCreatures()).toEqual([])
    expect(await store.getCompanion()).toBeNull()
  })
})

describe('openStore (repair of a partial starter)', () => {
  it('creates the missing creature and companion when only the profile monster exists', async () => {
    const name = uniqueName()
    const raw = new Dexie(name)
    raw.version(1).stores({ stats: 'id, char', tests: '++id, at' })
    raw.version(2).stores({ stats: 'id, char', tests: '++id, at', profile: 'key' })
    raw.version(3).stores({ stats: 'id, char', tests: '++id, at', profile: 'key', stageProgress: 'id' })
    raw.version(4).stores({ stats: 'id, char', tests: '++id, at', profile: 'key', stageProgress: 'id', creatures: 'id' })
    await raw.open()
    await raw.table('profile').put({ key: 'monster', species: 'byakko', maxLearned: 0, chosenAt: 4, exp: 0 })
    raw.close()
    const store = await openStore(name)
    expect(await store.getMonster()).toMatchObject({ species: 'byakko', exp: 0 })
    expect(await store.getCreature('byakko')).toEqual({ id: 'byakko', exp: 0, count: 1, firstCaughtAt: 4 })
    expect(await store.getCompanion()).toBe('byakko')
    expect(await store.addExp('byakko', 10)).toEqual({ expBefore: 0, expAfter: 10 })
  })
})

describe('openStore (schema upgrade)', () => {
  it('opens a version-1 database without losing its records', async () => {
    const name = uniqueName()
    const old = new Dexie(name)
    old.version(1).stores({ stats: 'id, char', tests: '++id, at' })
    await old.open()
    await old.table('stats').put({ id: 'q1', char: '日', type: 'read', wrong: 1, right: 0, weakness: 1, lastCorrect: false, lastAt: 5 })
    await old.table('tests').add(rec(7))
    old.close()
    const store = await openStore(name)
    expect(store.available).toBe(true)
    expect((await store.allStats()).map((s) => s.id)).toEqual(['q1'])
    expect((await store.listTestRecords()).map((r) => r.at)).toEqual([7])
    expect(await store.getMonster()).toBeNull()
  })
})
