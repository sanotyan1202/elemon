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
    await store.chooseMonster('byakko', 12, 1)
    const second = await store.chooseMonster('suzaku', 0, 2)
    expect(second).toMatchObject({ species: 'byakko', maxLearned: 12 })
    expect(await store.getMonster()).toMatchObject({ species: 'byakko', maxLearned: 12, chosenAt: 1 })
  })

  it('raises maxLearned but never lowers it', async () => {
    const store = await make()
    expect(await store.raiseMaxLearned(10)).toEqual({ before: 0, after: 0 })
    await store.chooseMonster('seiryu', 12, 1)
    expect(await store.raiseMaxLearned(30)).toEqual({ before: 12, after: 30 })
    expect(await store.raiseMaxLearned(5)).toEqual({ before: 30, after: 30 })
    expect((await store.getMonster())?.maxLearned).toBe(30)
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
    await store.chooseMonster('suzaku', 3, 1)
    await store.resetAll()
    expect(await store.allStats()).toEqual([])
    expect(await store.listTestRecords()).toEqual([])
    expect(await store.getMonster()).toBeNull()
  })
})

describe.each([
  ['IndexedDB', async (): Promise<Store> => openStore(uniqueName())],
  ['memory', async (): Promise<Store> => createMemoryStore()],
])('stage progress (%s)', (_label, make) => {
  it('clears a stage only when both read and write have reached 100, and adds exp once', async () => {
    const store = await make()
    await store.chooseMonster('suzaku', 0, 1)
    expect(await store.recordStageTest('s1', 'read', 100, 140, 10)).toEqual({ clearedNow: false, expBefore: 0, expAfter: 0 })
    expect((await store.recordStageTest('s1', 'write', 90, 140, 11)).clearedNow).toBe(false)
    expect(await store.recordStageTest('s1', 'write', 100, 140, 12)).toEqual({ clearedNow: true, expBefore: 0, expAfter: 140 })
    expect(await store.recordStageTest('s1', 'write', 100, 140, 13)).toEqual({ clearedNow: false, expBefore: 140, expAfter: 140 })
    expect((await store.getMonster())?.exp).toBe(140)
    expect((await store.getStageProgress(['s1'])).get('s1')).toMatchObject({ bestRead: 100, bestWrite: 100, clearedAt: 12 })
  })

  it('keeps the best scores', async () => {
    const store = await make()
    await store.recordStageTest('s1', 'read', 80, 100, 1)
    await store.recordStageTest('s1', 'read', 60, 100, 2)
    expect((await store.getStageProgress(['s1'])).get('s1')?.bestRead).toBe(80)
  })

  it('clears the boss only with all correct and adds its exp once', async () => {
    const store = await make()
    await store.chooseMonster('suzaku', 0, 1)
    expect(await store.recordBoss('b1', 8, 10, 700, 5)).toEqual({ clearedNow: false, expBefore: 0, expAfter: 0 })
    expect(await store.recordBoss('b1', 10, 10, 700, 6)).toEqual({ clearedNow: true, expBefore: 0, expAfter: 700 })
    expect(await store.recordBoss('b1', 10, 10, 700, 7)).toEqual({ clearedNow: false, expBefore: 700, expAfter: 700 })
    expect((await store.getStageProgress(['b1'])).get('b1')).toMatchObject({ bossBest: 10, clearedAt: 6 })
  })

  it('records progress without a monster and reports exp 0', async () => {
    const store = await make()
    await store.recordStageTest('s1', 'read', 100, 140, 1)
    expect(await store.recordStageTest('s1', 'write', 100, 140, 2)).toEqual({ clearedNow: true, expBefore: 0, expAfter: 0 })
    expect(await store.getMonster()).toBeNull()
  })

  it('records the best practice successes', async () => {
    const store = await make()
    await store.recordPractice('s1', 3)
    await store.recordPractice('s1', 2)
    await store.recordPractice('s1', 5)
    expect((await store.allStageProgress()).find((p) => p.id === 's1')?.bestPractice).toBe(5)
  })

  it('resetAll clears stage progress', async () => {
    const store = await make()
    await store.recordPractice('s1', 3)
    await store.resetAll()
    expect(await store.allStageProgress()).toEqual([])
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
    await store.chooseMonster('suzaku', 0, 1)
    expect(await store.recordStageTest('s', 'read', 100, 50, 1)).toMatchObject({ expBefore: 0 })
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
