import { describe, expect, it } from 'vitest'
import { createMemoryStore } from '../../src/storage/db'
import { backoffDelay, createSync, RemoteError, type Remote } from '../../src/sync/sync'
import { createMemoryRemote } from '../../src/sync/memoryRemote'

function setup(opts: { online?: boolean } = {}) {
  const store = createMemoryStore()
  const remote = createMemoryRemote()
  const net = { online: opts.online ?? true }
  let t = 1_000
  const clock = { now: () => t, advance: (ms: number) => (t += ms) }
  const sync = createSync({ store, remote, online: () => net.online, now: clock.now })
  return { store, remote, net, clock, sync }
}

describe('backoffDelay', () => {
  it('doubles from the base up to the max', () => {
    expect(backoffDelay(0)).toBe(0)
    expect(backoffDelay(1, 1000, 60_000)).toBe(1000)
    expect(backoffDelay(2, 1000, 60_000)).toBe(2000)
    expect(backoffDelay(4, 1000, 60_000)).toBe(8000)
    expect(backoffDelay(30, 1000, 60_000)).toBe(60_000)
  })
})

describe('flush', () => {
  it('sends nothing while offline and everything once online', async () => {
    const { store, remote, net, sync } = setup({ online: false })
    await store.chooseMonster('byakko', 1)
    await store.catchCreature('x', 0, 2)
    await store.recordAnswer('q1', '日', 'read', true, 3)
    await store.saveTestRecord({ at: 4, grade: 1, type: 'read', score: 1, max: 1, items: [] })
    expect(await sync.flush()).toMatchObject({ ok: false, sent: 0 })
    expect(remote.upserts).toEqual([])
    expect(await sync.pendingCount()).toBe(5)

    net.online = true
    expect(await sync.flush()).toMatchObject({ ok: true, sent: 5, pending: 0 })
    expect(await sync.pendingCount()).toBe(0)
    expect(remote.rows('creatures').map((r) => r.id).sort()).toEqual(['byakko', 'x'])
    expect(remote.rows('profiles')).toEqual([{ name: null, name_at: null, starter: 'byakko', starter_at: 1, companion: 'byakko', companion_at: 1, sound: null, sound_at: null }])
    expect(remote.rows('question_stats')).toHaveLength(1)
    expect(remote.rows('test_records')).toHaveLength(1)
  })

  it('sends in outbox order, one upsert per run of the same table', async () => {
    const { store, remote, sync } = setup()
    await store.recordAnswer('q1', '日', 'read', true, 1)
    await store.recordAnswer('q2', '日', 'read', true, 1)
    await store.catchCreature('x', 0, 2)
    await store.recordAnswer('q3', '日', 'read', true, 1)
    await sync.flush()
    expect(remote.upserts.map((u) => [u.table, u.rows.length])).toEqual([
      ['question_stats', 2],
      ['creatures', 1],
      ['question_stats', 1],
    ])
  })

  it('keeps entries when sending fails, waits with backoff, then retries', async () => {
    const { store, remote, clock, sync } = setup()
    await store.recordAnswer('q1', '日', 'read', true, 1)
    await store.catchCreature('x', 0, 2)
    remote.failNext('creatures')
    const first = await sync.flush()
    expect(first).toMatchObject({ ok: false, sent: 1, pending: 1 })
    // 成功した分だけ消え、失敗した分は残る
    expect((await store.outboxEntries()).map((e) => e.table)).toEqual(['creatures'])
    expect(remote.rows('question_stats')).toHaveLength(1)
    expect(remote.rows('creatures')).toHaveLength(0)

    // 待ち時間の間は送らない
    const calls = remote.upserts.length
    expect(await sync.flush()).toMatchObject({ ok: false, sent: 0, pending: 1 })
    expect(remote.upserts.length).toBe(calls)

    clock.advance(sync.retryDelay())
    expect(await sync.flush()).toMatchObject({ ok: true, sent: 1, pending: 0 })
    expect(remote.rows('creatures')).toHaveLength(1)
  })

  it('force ignores the backoff wait', async () => {
    const { store, remote, sync } = setup()
    await store.catchCreature('x', 0, 2)
    remote.failNext('creatures')
    await sync.flush()
    expect(await sync.flush({ force: true })).toMatchObject({ ok: true, pending: 0 })
  })

  it('the wait grows with each failure and resets after a success', async () => {
    const { store, remote, clock, sync } = setup()
    await store.catchCreature('x', 0, 2)
    remote.failNext('creatures')
    await sync.flush()
    const d1 = sync.retryDelay()
    clock.advance(d1)
    remote.failNext('creatures')
    await sync.flush()
    expect(sync.retryDelay()).toBe(d1 * 2)
    clock.advance(sync.retryDelay())
    await sync.flush()
    expect(sync.retryDelay()).toBe(0)
  })

  it('a row changed while it is being sent is sent again later (not lost)', async () => {
    const { store, remote, sync } = setup()
    await store.recordAnswer('q1', '日', 'read', false, 1)
    remote.onUpsert = async () => {
      remote.onUpsert = undefined
      await store.recordAnswer('q1', '日', 'read', true, 2)
    }
    await sync.flush()
    expect(remote.rows('question_stats')[0]).toMatchObject({ wrong: 1, right: 1, last_at: 2 })
    expect(await sync.pendingCount()).toBe(0)
  })

  it('does not run two flushes at once', async () => {
    const { store, remote, sync } = setup()
    await store.recordAnswer('q1', '日', 'read', false, 1)
    const [a, b] = await Promise.all([sync.flush(), sync.flush()])
    expect(a).toEqual(b)
    expect(remote.upserts).toHaveLength(1)
  })

  it('a permanent error retries the batch row by row and sets the bad row aside so later rows still go', async () => {
    const { store, remote, sync } = setup()
    for (const q of ['q1', 'q2', 'q3']) await store.recordAnswer(q, '日', 'read', true, 1)
    await store.catchCreature('x', 0, 2)
    remote.reject('question_stats', 'q2')
    const r = await sync.flush()
    expect(r).toMatchObject({ ok: true, pending: 0, rejected: 1 })
    expect(remote.rows('question_stats').map((s) => s.id).sort()).toEqual(['q1', 'q3'])
    expect(remote.rows('creatures')).toHaveLength(1)
    expect(await store.deadLetters()).toMatchObject([{ table: 'question_stats', key: 'q2' }])
    expect(sync.retryDelay()).toBe(0)
  })

  it('a temporary error while retrying row by row keeps the rest for later', async () => {
    const { store, remote, sync } = setup()
    for (const q of ['q1', 'q2', 'q3']) await store.recordAnswer(q, '日', 'read', true, 1)
    remote.reject('question_stats', 'q1')
    // まとめて送る1回目は q1 で permanent。1行ずつの2回目（q1）も permanent、3回目（q2）で一時的な失敗
    let calls = 0
    remote.onBeforeUpsert = () => {
      if (++calls === 3) throw new RemoteError('temporary', 'network')
    }
    const r = await sync.flush()
    expect(r).toMatchObject({ ok: false, rejected: 1 })
    expect((await store.outboxEntries()).map((e) => e.key)).toEqual(['q2', 'q3'])
    expect(sync.retryDelay()).toBeGreaterThan(0)
  })

  it('a forced flush asked during a normal flush runs after it instead of being dropped', async () => {
    const { store, remote, sync } = setup()
    await store.recordAnswer('q1', '日', 'read', true, 1)
    remote.failNext('question_stats')
    await sync.flush() // 失敗して待ち時間に入る
    // 待ち時間中のふつうの flush（何も送らずに終わる）の最中に、force を頼む
    const normal = sync.flush()
    const forced = sync.flush({ force: true })
    expect(await normal).toMatchObject({ ok: false, sent: 0 })
    expect(await forced).toMatchObject({ ok: true, sent: 1, pending: 0 })
    expect(remote.rows('question_stats')).toHaveLength(1)
  })

  it('coalesced repeated updates are sent as one row', async () => {
    const { store, remote, sync } = setup({ online: false })
    await store.catchCreature('x', 0, 1)
    for (let i = 0; i < 20; i++) await store.addExp('x', 5)
    expect(await sync.pendingCount()).toBe(1)
    const s2 = createSync({ store, remote, online: () => true })
    await s2.flush()
    expect(remote.upserts).toHaveLength(1)
    expect(remote.rows('creatures')).toEqual([{ id: 'x', exp: 100, count: 1, first_caught_at: 1 }])
  })
})

describe('pullAndMerge', () => {
  it('does nothing offline', async () => {
    const { sync, remote } = setup({ online: false })
    expect(await sync.pullAndMerge()).toBe(false)
    expect(remote.selects).toEqual([])
  })

  it('reads every table, merges, and sends what the server lacks', async () => {
    const { store, remote, sync } = setup()
    remote.seed('creatures', [{ id: 'x', exp: 500, count: 1, first_caught_at: 3 }])
    await store.catchCreature('y', 0, 4)
    await store.removeOutbox((await store.outboxEntries()).map((e) => e.seq))
    expect(await sync.pullAndMerge()).toBe(true)
    expect(remote.selects.sort()).toEqual(['creatures', 'profiles', 'question_stats', 'stage_progress', 'test_records'])
    expect((await store.getCreature('x'))?.exp).toBe(500)
    expect(remote.rows('creatures').map((r) => r.id).sort()).toEqual(['x', 'y'])
    expect(await sync.pendingCount()).toBe(0)
  })

  it('a failed read leaves local data untouched and reports false', async () => {
    const { store, remote, sync } = setup()
    await store.catchCreature('y', 0, 4)
    remote.failSelect = true
    expect(await sync.pullAndMerge()).toBe(false)
    expect(await store.getCreature('y')).toMatchObject({ exp: 0 })
    expect(await sync.pendingCount()).toBe(1)
  })
})

describe('two devices', () => {
  it('merging never lowers exp, counts, best scores or clears — on either device or the server', async () => {
    const remote = createMemoryRemote()
    const a = createMemoryStore()
    const b = createMemoryStore()
    const net = { a: false, b: false }
    const syncA = createSync({ store: a, remote, online: () => net.a })
    const syncB = createSync({ store: b, remote, online: () => net.b })

    // A を最初に使い、サーバーに送る
    net.a = true
    await a.chooseMonster('byakko', 1)
    await a.addExp('byakko', 100)
    await syncA.flush()
    net.a = false

    // B でログイン（サーバーから受け取る）
    net.b = true
    await syncB.pullAndMerge()
    net.b = false

    // 2台ともオフラインで遊ぶ
    await a.addExp('byakko', 50) // A: 150
    await a.recordStageTest('s1', 'read', 100, 10)
    await a.recordStageTest('s1', 'write', 100, 11) // A がクリア
    await a.recordAnswer('q1', '日', 'read', false, 20)
    await b.addExp('byakko', 300) // B: 400
    await b.catchCreature('x', 0, 12)
    await b.catchCreature('x', 30, 13)
    await b.recordStageTest('s1', 'read', 80, 14)
    await b.recordAnswer('q1', '日', 'read', true, 30)
    await b.saveTestRecord({ at: 15, grade: 1, type: 'read', score: 1, max: 1, items: [] })
    await a.saveTestRecord({ at: 16, grade: 1, type: 'read', score: 0, max: 1, items: [] })

    // B が先につながって送る、そのあと A（A は古い経験値を送るが、サーバーは減らさない）
    net.b = true
    await syncB.flush()
    net.a = true
    await syncA.flush()
    expect(remote.rows('creatures').find((r) => r.id === 'byakko')?.exp).toBe(400)

    // 両方がサーバーと合わせる
    await syncA.pullAndMerge()
    await syncB.pullAndMerge()

    for (const s of [a, b]) {
      expect((await s.getCreature('byakko'))?.exp).toBe(400)
      expect(await s.getCreature('x')).toMatchObject({ exp: 30, count: 2, firstCaughtAt: 12 })
      expect((await s.getStageProgress(['s1'])).get('s1')).toMatchObject({ bestRead: 100, bestWrite: 100, clearedAt: 11 })
      expect((await s.getStats(['q1'])).get('q1')).toMatchObject({ wrong: 1, right: 1, lastCorrect: true, lastAt: 30 })
      expect((await s.listTestRecords()).map((r) => r.at)).toEqual([16, 15])
      expect(await s.getMonster()).toMatchObject({ species: 'byakko', exp: 400 })
      expect(await s.outboxCount()).toBe(0)
    }
    expect(remote.rows('stage_progress')[0]).toMatchObject({ best_read: 100, best_write: 100, cleared_at: 11 })
    expect(remote.rows('test_records')).toHaveLength(2)
  })
})

describe('met creatures sync', () => {
  it('round-trips as met: creatures rows; the union reaches both devices; caught creatures stay separate', async () => {
    const remote = createMemoryRemote()
    const a = createMemoryStore()
    const b = createMemoryStore()
    const syncA = createSync({ store: a, remote, online: () => true })
    const syncB = createSync({ store: b, remote, online: () => true })

    await a.markMet('g1-01', 10)
    await a.markMet('g1-boss', 11)
    await b.markMet('g1-01', 5)
    await b.markMet('g2-03', 12)
    await b.catchCreature('g2-03', 0, 13)
    expect(await syncA.flush()).toMatchObject({ ok: true })
    expect(await syncB.flush()).toMatchObject({ ok: true })
    // サーバーの 表は かわらない: creatures 表の `met:` の 行（count 0）
    expect(remote.rows('creatures').filter((r) => r.id.startsWith('met:')).sort((x, y) => (x.id < y.id ? -1 : 1))).toEqual([
      { id: 'met:g1-01', exp: 0, count: 0, first_caught_at: 5 },
      { id: 'met:g1-boss', exp: 0, count: 0, first_caught_at: 11 },
      { id: 'met:g2-03', exp: 0, count: 0, first_caught_at: 12 },
    ])

    await syncA.pullAndMerge()
    await syncB.pullAndMerge()
    for (const s of [a, b]) {
      expect((await s.allMet()).sort((x, y) => (x.id < y.id ? -1 : 1))).toEqual([
        { id: 'g1-01', at: 5 },
        { id: 'g1-boss', at: 11 },
        { id: 'g2-03', at: 12 },
      ])
      expect((await s.allCreatures()).map((c) => c.id)).toEqual(['g2-03'])
      expect(await s.outboxCount()).toBe(0)
    }
  })
})

describe('memory remote', () => {
  it('merges on upsert like the server triggers (a stale row does not lower values)', async () => {
    const remote: Remote = createMemoryRemote()
    await remote.upsert('creatures', [{ id: 'x', exp: 100, count: 2, first_caught_at: 5 }])
    await remote.upsert('creatures', [{ id: 'x', exp: 10, count: 1, first_caught_at: 9 }])
    expect(await remote.selectAll('creatures')).toEqual([{ id: 'x', exp: 100, count: 2, first_caught_at: 5, user_id: 'me', player_id: expect.any(String), updated_at: expect.any(String) }])
    expect(await remote.selectAll('profiles')).toEqual([])
  })
})
