import Dexie from 'dexie'
import { describe, expect, it } from 'vitest'
import { createMemoryStore, openStore, WriteBlockedError, type Store } from '../../src/storage/db'

const uniqueName = () => 'test-players-' + Math.random()

describe('openStore (v7 → v8: players)', () => {
  it('the records of the current owner become player 1 (player id = account id), nothing else changes', async () => {
    const name = uniqueName()
    const old = new Dexie(name)
    old.version(7).stores({
      stats: 'id, char',
      tests: '++id, at, uid',
      profile: 'key',
      stageProgress: 'id',
      creatures: 'id',
      met: 'id',
      outbox: '++seq, [table+key]',
      deadletter: '++id',
    })
    await old.open()
    await old.table('profile').put({ key: 'owner', id: 'user-a', email: 'a@example.com' })
    await old.table('profile').put({ key: 'monster', species: 'seiryu', maxLearned: 0, chosenAt: 1, exp: 0 })
    await old.table('creatures').put({ id: 'seiryu', exp: 40, count: 1, firstCaughtAt: 1 })
    // 送れていない 行も そのまま 残る（新しい アプリが 1人目として 送る）
    await old.table('outbox').add({ table: 'creatures', key: 'seiryu', row: { id: 'seiryu', exp: 40, count: 1, first_caught_at: 1 }, at: 1 })
    old.close()

    const store = await openStore(name)
    expect(store.available).toBe(true)
    expect(await store.getOwner()).toEqual({ id: 'user-a', email: 'a@example.com', playerId: 'user-a' })
    expect((await store.getCreature('seiryu'))?.exp).toBe(40)
    expect(await store.outboxCount()).toBe(1)
    // 行に playerId が 入っている（古い 行の よみかえだけ ではない）
    const raw = new Dexie(name)
    await raw.open()
    expect(await raw.table('profile').get('owner')).toMatchObject({ playerId: 'user-a' })
    raw.close()
  })
})

describe.each([
  ['memory', async () => createMemoryStore()],
  ['IndexedDB', async () => openStore(uniqueName())],
] as [string, () => Promise<Store>][])('players (%s)', (_label, make) => {
  it('keeps the player name and sends it with the profile row (newer wins)', async () => {
    const store = await make()
    expect(await store.getPlayerName()).toBeNull()
    await store.setPlayerName('たろう')
    expect(await store.getPlayerName()).toBe('たろう')
    const e = (await store.outboxEntries()).find((x) => x.table === 'profiles')
    expect(e?.row).toMatchObject({ name: 'たろう', name_at: expect.any(Number) })
    // サーバーの なまえ（新しい）を 受けとる
    await store.mergeRemote('profiles', [{ name: 'じろう', name_at: Number.MAX_SAFE_INTEGER, starter: null, starter_at: null, companion: null, companion_at: null, sound: null, sound_at: null }])
    expect(await store.getPlayerName()).toBe('じろう')
  })

  it('a write guard stops play writes into records that now belong to someone else', async () => {
    const store = await make()
    await store.setOwner({ id: 'u', email: null, playerId: 'p1' })
    await store.chooseMonster('seiryu', 1)
    let expected = 'p1'
    const off = store.setWriteGuard((o) => o?.playerId === expected)
    await store.recordAnswer('q1', '日', 'read', true, 1)
    expected = 'p2' // ほかの タブで p2 に 切りかえた
    await expect(store.recordAnswer('q2', '日', 'read', true, 1)).rejects.toBeInstanceOf(WriteBlockedError)
    await expect(store.catchCreature('x', 0, 1)).rejects.toBeInstanceOf(WriteBlockedError)
    await expect(store.recordStageBattle('g1-01', 100, 1)).rejects.toBeInstanceOf(WriteBlockedError)
    await expect(store.saveTestRecord({ at: 1, grade: 1, type: 'read', score: 1, max: 1, items: [] })).rejects.toBeInstanceOf(WriteBlockedError)
    await expect(store.setPlayerName('x')).rejects.toBeInstanceOf(WriteBlockedError)
    expect((await store.getStats(['q2'])).size).toBe(0)
    // 読むのは とめない
    expect(await store.getMonster()).not.toBeNull()
    off()
    await store.recordAnswer('q2', '日', 'read', true, 1)
    expect((await store.getStats(['q2'])).size).toBe(1)
  })
})
