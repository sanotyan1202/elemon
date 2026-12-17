import { describe, expect, it } from 'vitest'
import Dexie from 'dexie'
import { createMemoryStore, openStore, type Store, type TestRecord } from '../../src/storage/db'

let n = 0
const uniqueName = () => `kanzy-outbox-${Date.now()}-${n++}`

const rec = (at: number): TestRecord => ({ at, grade: 1, type: 'read', score: 1, max: 2, items: [{ questionId: 'q1', char: '日', correct: true }] })

describe.each([
  ['IndexedDB', async (): Promise<Store> => openStore(uniqueName())],
  ['memory', async (): Promise<Store> => createMemoryStore()],
])('outbox (%s)', (_label, make) => {
  it('starts empty', async () => {
    const store = await make()
    expect(await store.outboxCount()).toBe(0)
    expect(await store.outboxEntries()).toEqual([])
  })

  it('enqueues an answer and coalesces repeated answers to the same question', async () => {
    const store = await make()
    await store.recordAnswer('q1', '日', 'read', false, 1)
    await store.recordAnswer('q1', '日', 'read', true, 2)
    await store.recordAnswer('q2', '月', 'read', true, 3)
    const entries = await store.outboxEntries()
    expect(entries.map((e) => [e.table, e.key])).toEqual([
      ['question_stats', 'q1'],
      ['question_stats', 'q2'],
    ])
    expect(entries[0].row).toMatchObject({ id: 'q1', wrong: 1, right: 1, last_at: 2, last_correct: true })
    expect(entries.every((e) => typeof e.seq === 'number' && typeof e.at === 'number')).toBe(true)
  })

  it('gives every test record a unique uid and enqueues it', async () => {
    const store = await make()
    await store.saveTestRecord(rec(1))
    await store.saveTestRecord(rec(2))
    const list = await store.listTestRecords()
    expect(list.every((r) => typeof r.uid === 'string' && r.uid.length > 0)).toBe(true)
    expect(new Set(list.map((r) => r.uid)).size).toBe(2)
    const entries = (await store.outboxEntries()).filter((e) => e.table === 'test_records')
    expect(entries.map((e) => e.key).sort()).toEqual(list.map((r) => r.uid).sort())
    expect(entries[0].row).toMatchObject({ at: 1, grade: 1, type: 'read', kind: null, stage_id: null })
  })

  it('keeps a uid given by the caller', async () => {
    const store = await make()
    await store.saveTestRecord({ ...rec(1), uid: 'fixed' })
    expect((await store.listTestRecords())[0].uid).toBe('fixed')
  })

  it('enqueues creatures on catch and exp, but not when nothing changes', async () => {
    const store = await make()
    await store.addExp('x', 10)
    expect(await store.outboxCount()).toBe(0)
    await store.catchCreature('x', 0, 5)
    await store.addExp('x', 10)
    const entries = await store.outboxEntries()
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({ table: 'creatures', key: 'x', row: { id: 'x', exp: 10, count: 1, first_caught_at: 5 } })
  })

  it('enqueues stage progress', async () => {
    const store = await make()
    await store.recordStageTest('s1', 'read', 100, 1)
    await store.recordStageTest('s1', 'write', 100, 2)
    await store.recordBoss('b1', 3, 10, 3)
    await store.recordStageBattle('s3', 100, 4)
    const entries = await store.outboxEntries()
    expect(entries.map((e) => e.key).sort()).toEqual(['b1', 's1', 's3'])
    expect(entries.find((e) => e.key === 's1')?.row).toMatchObject({ best_read: 100, best_write: 100, best_practice: 0, cleared_at: 2 })
    expect(entries.find((e) => e.key === 's3')?.row).toMatchObject({ best_read: 100, best_write: 100, cleared_at: 4 })
  })

  it('enqueues the single profile row when the starter, companion or sound changes, not on reads', async () => {
    const store = await make()
    await store.getMonster()
    await store.getSound()
    await store.getCompanion()
    expect(await store.outboxCount()).toBe(0)
    await store.chooseMonster('byakko', 7)
    await store.getMonster()
    await store.setCompanion('byakko')
    await store.saveSound({ bgmOn: false, seOn: true, bgmVolume: 0.2, seVolume: 0.3 })
    const profiles = (await store.outboxEntries()).filter((e) => e.table === 'profiles')
    expect(profiles).toHaveLength(1)
    expect(profiles[0]).toMatchObject({
      key: 'profile',
      row: { starter: 'byakko', starter_at: 7, companion: 'byakko', sound: { bgmOn: false, seOn: true, bgmVolume: 0.2, seVolume: 0.3 } },
    })
    expect(typeof (profiles[0].row as { companion_at: unknown }).companion_at).toBe('number')
    // 読み出しには更新日時が混ざらない
    expect(await store.getSound()).toEqual({ bgmOn: false, seOn: true, bgmVolume: 0.2, seVolume: 0.3 })
    // 最初の1匹の記録も積まれる
    expect((await store.outboxEntries()).some((e) => e.table === 'creatures' && e.key === 'byakko')).toBe(true)
  })

  it('removes only the given entries; a row re-queued while sending stays', async () => {
    const store = await make()
    await store.recordAnswer('q1', '日', 'read', false, 1)
    await store.recordAnswer('q2', '月', 'read', false, 1)
    const sent = await store.outboxEntries()
    // 送っている間に q1 がまた変わった
    await store.recordAnswer('q1', '日', 'read', true, 2)
    await store.removeOutbox(sent.map((e) => e.seq))
    const left = await store.outboxEntries()
    expect(left).toHaveLength(1)
    expect(left[0]).toMatchObject({ key: 'q1', row: { right: 1, last_at: 2 } })
  })

  it('reports which local data exists and wipes everything including the outbox', async () => {
    const store = await make()
    expect(await store.localPresence()).toEqual({ hasAny: false, monster: false, creatures: 0, stages: 0, stats: 0, tests: 0 })
    await store.saveSound({ bgmOn: false, seOn: false, bgmVolume: 0, seVolume: 0 })
    expect((await store.localPresence()).hasAny).toBe(false)
    await store.chooseMonster('suzaku', 1)
    await store.recordAnswer('q1', '日', 'read', true, 1)
    await store.saveTestRecord(rec(1))
    await store.recordStageBattle('s1', 0, 1)
    expect(await store.localPresence()).toEqual({ hasAny: true, monster: true, creatures: 1, stages: 1, stats: 1, tests: 1 })
    await store.wipeLocal()
    expect(await store.localPresence()).toEqual({ hasAny: false, monster: false, creatures: 0, stages: 0, stats: 0, tests: 0 })
    expect(await store.outboxCount()).toBe(0)
    expect(await store.getSound()).toMatchObject({ bgmOn: true })
  })

  it('wipeLocal({onlyIfOutboxEmpty}) keeps everything while rows wait to be sent', async () => {
    const store = await make()
    await store.chooseMonster('suzaku', 1)
    const r = await store.wipeLocal({ onlyIfOutboxEmpty: true })
    expect(r).toEqual({ wiped: false, outbox: 2, deadLetters: 0 })
    expect(await store.getMonster()).not.toBeNull()
    expect(await store.outboxCount()).toBe(2)

    await store.removeOutbox((await store.outboxEntries()).map((e) => e.seq))
    expect(await store.wipeLocal({ onlyIfOutboxEmpty: true })).toEqual({ wiped: true, outbox: 0, deadLetters: 0 })
    expect(await store.getMonster()).toBeNull()
  })

  it('moves rejected rows to the dead letters; wipe needs discardDeadLetters for them', async () => {
    const store = await make()
    await store.recordAnswer('q1', '日', 'read', true, 1)
    await store.recordAnswer('q2', '日', 'read', true, 1)
    const [first] = await store.outboxEntries()
    await store.moveToDeadLetter([first.seq], 'check violation')
    expect((await store.outboxEntries()).map((e) => e.key)).toEqual(['q2'])
    expect(await store.deadLetterCount()).toBe(1)
    expect(await store.deadLetters()).toMatchObject([{ table: 'question_stats', key: 'q1', error: 'check violation' }])

    await store.removeOutbox((await store.outboxEntries()).map((e) => e.seq))
    expect(await store.wipeLocal({ onlyIfOutboxEmpty: true })).toEqual({ wiped: false, outbox: 0, deadLetters: 1 })
    expect(await store.allStats()).toHaveLength(2)
    expect(await store.wipeLocal({ onlyIfOutboxEmpty: true, discardDeadLetters: true })).toMatchObject({ wiped: true })
    expect(await store.allStats()).toHaveLength(0)
    expect(await store.deadLetterCount()).toBe(0)
  })

  it('remembers the owner of the local records until wiped', async () => {
    const store = await make()
    expect(await store.getOwner()).toBeNull()
    await store.setOwner({ id: 'user-1', email: 'a@example.com' })
    // プレイヤーを はぶくと 1人目（id = アカウントの id）
    expect(await store.getOwner()).toEqual({ id: 'user-1', email: 'a@example.com', playerId: 'user-1' })
    await store.setOwner({ id: 'user-1', email: 'a@example.com', playerId: 'p2' })
    expect(await store.getOwner()).toEqual({ id: 'user-1', email: 'a@example.com', playerId: 'p2' })
    expect(await store.outboxCount()).toBe(0)
    expect((await store.localPresence()).hasAny).toBe(false)
    await store.wipeLocal()
    expect(await store.getOwner()).toBeNull()
    // 一度ログインに使われた印は、消しても残る
    expect(await store.wasEverLoggedIn()).toBe(true)
    await store.resetAll()
    expect(await store.wasEverLoggedIn()).toBe(true)
  })
})

describe.each([
  ['IndexedDB', async (): Promise<Store> => openStore(uniqueName())],
  ['memory', async (): Promise<Store> => createMemoryStore()],
])('mergeRemote (%s)', (_label, make) => {
  it('keeps the larger exp locally and queues it when the server is behind', async () => {
    const store = await make()
    await store.catchCreature('x', 0, 10)
    await store.addExp('x', 100)
    await store.removeOutbox((await store.outboxEntries()).map((e) => e.seq))
    await store.mergeRemote('creatures', [{ id: 'x', exp: 40, count: 3, first_caught_at: 5, user_id: 'u' }])
    expect(await store.getCreature('x')).toEqual({ id: 'x', exp: 100, count: 3, firstCaughtAt: 5 })
    expect((await store.outboxEntries()).map((e) => e.row)).toEqual([{ id: 'x', exp: 100, count: 3, first_caught_at: 5 }])
  })

  it('takes server rows that are ahead without queueing them back', async () => {
    const store = await make()
    await store.mergeRemote('creatures', [{ id: 'y', exp: 40, count: 1, first_caught_at: 5 }])
    await store.mergeRemote('stage_progress', [{ id: 's', best_read: 100, best_write: 100, best_practice: 0, boss_best: 0, cleared_at: 9 }])
    expect(await store.getCreature('y')).toEqual({ id: 'y', exp: 40, count: 1, firstCaughtAt: 5 })
    expect((await store.getStageProgress(['s'])).get('s')?.clearedAt).toBe(9)
    expect(await store.outboxCount()).toBe(0)
  })

  it('queues local-only rows (first login migration)', async () => {
    const store = await make()
    await store.recordAnswer('q1', '日', 'read', true, 1)
    await store.removeOutbox((await store.outboxEntries()).map((e) => e.seq))
    await store.mergeRemote('question_stats', [])
    expect((await store.outboxEntries()).map((e) => e.key)).toEqual(['q1'])
  })

  it('adds server test records with their ids and keeps local ones', async () => {
    const store = await make()
    await store.saveTestRecord({ ...rec(1), uid: 'local' })
    await store.mergeRemote('test_records', [
      { id: 'remote', at: 2, grade: 1, type: 'write', kind: 'boss', stage_id: 'b', score: 1, max: 1, items: [] },
      { id: 'local', at: 1, grade: 1, type: 'read', kind: null, stage_id: null, score: 1, max: 2, items: rec(1).items },
    ])
    const list = await store.listTestRecords()
    expect(list.map((r) => r.uid)).toEqual(['remote', 'local'])
    expect(list[0]).toMatchObject({ kind: 'boss', stageId: 'b', type: 'write' })
  })

  it('merges the profile: earlier starter, newer companion', async () => {
    const store = await make()
    await store.chooseMonster('suzaku', 50)
    await store.mergeRemote('profiles', [
      { starter: 'byakko', starter_at: 20, companion: 'z', companion_at: Number.MAX_SAFE_INTEGER, sound: null, sound_at: null },
    ])
    expect(await store.getMonster()).toMatchObject({ species: 'byakko', chosenAt: 20 })
    expect(await store.getCompanion()).toBe('z')
  })

  it('a fresh device takes the server profile', async () => {
    const store = await make()
    await store.mergeRemote('profiles', [
      { starter: 'byakko', starter_at: 20, companion: 'byakko', companion_at: 21, sound: { bgmOn: false, seOn: true, bgmVolume: 0.1, seVolume: 0.2 }, sound_at: 22 },
    ])
    await store.mergeRemote('creatures', [{ id: 'byakko', exp: 300, count: 1, first_caught_at: 20 }])
    expect(await store.getMonster()).toMatchObject({ species: 'byakko', exp: 300 })
    expect(await store.getSound()).toEqual({ bgmOn: false, seOn: true, bgmVolume: 0.1, seVolume: 0.2 })
    expect(await store.outboxCount()).toBe(0)
  })
})

describe('openStore (v4 → v5 upgrade)', () => {
  it('gives existing test records unique uids and adds an empty outbox', async () => {
    const name = uniqueName()
    const old = new Dexie(name)
    old.version(4).stores({ stats: 'id, char', tests: '++id, at', profile: 'key', stageProgress: 'id', creatures: 'id' })
    await old.open()
    await old.table('tests').add(rec(1))
    await old.table('tests').add(rec(2))
    old.close()
    const store = await openStore(name)
    expect(store.available).toBe(true)
    const list = await store.listTestRecords()
    expect(list.map((r) => r.at)).toEqual([2, 1])
    expect(list.every((r) => typeof r.uid === 'string' && r.uid.length > 0)).toBe(true)
    expect(new Set(list.map((r) => r.uid)).size).toBe(2)
    expect(await store.outboxCount()).toBe(0)
    expect((await store.localPresence()).tests).toBe(2)
  })
})
