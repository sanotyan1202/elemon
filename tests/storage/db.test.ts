import { afterEach, describe, expect, it, vi } from 'vitest'
import { openStore, type TestRecord } from '../../src/storage/db'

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
