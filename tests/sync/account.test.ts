import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryStore } from '../../src/storage/db'
import { cleanPlayerName, createAccount, maskEmail } from '../../src/sync/account'
import { startSyncLoop } from '../../src/sync/loop'
import { createMemoryRemote } from '../../src/sync/memoryRemote'
import { createSync, RemoteError } from '../../src/sync/sync'
import { alice, bob, createFakeAuth } from './fakeAuth'

function setup(opts: { online?: boolean } = {}) {
  const store = createMemoryStore()
  const remote = createMemoryRemote()
  const net = { online: opts.online ?? true }
  const session = { id: alice.id as string | null }
  const sync = createSync({ store, remote, online: () => net.online, sessionUserId: () => session.id })
  const auth = createFakeAuth({ user: alice })
  const account = createAccount({ store, auth, sync, remote })
  return { store, remote, net, sync, auth, account, session }
}

describe('first login', () => {
  it('asks only for records made before any login', async () => {
    const { store, account } = setup()
    expect(await account.decide(alice)).toEqual({ kind: 'fresh' })
    await store.chooseMonster('seiryu', 1)
    expect(await account.decide(alice)).toEqual({ kind: 'ask' })
    await account.adopt(alice, alice.id, 'move')
    expect(await account.decide(alice)).toEqual({ kind: 'owner' })
    expect(await store.getOwner()).toEqual({ id: alice.id, email: alice.email, playerId: alice.id })
  })

  it("never offers another account's records: sent ones are wiped from the device", async () => {
    const { store, remote, account, session } = setup()
    // A の記録（送り終わっている）が残ったまま、セッションが切れて B がログインした場面
    await store.setOwner({ id: alice.id, email: alice.email, playerId: alice.id })
    await store.catchCreature('alice-only', 0, 1)
    await store.removeOutbox((await store.outboxEntries()).map((e) => e.seq))
    session.id = bob.id
    const d = await account.decide(bob)
    expect(d).toEqual({ kind: 'other-wiped', previous: { id: alice.id, email: alice.email, playerId: alice.id } })
    expect(await store.allCreatures()).toEqual([])
    expect(await store.getOwner()).toBeNull()
    const before = remote.upserts.length
    expect(await account.adopt(bob, bob.id, 'move')).toBe(true)
    expect(remote.upserts.slice(before).flatMap((u) => u.rows)).not.toContainEqual(expect.objectContaining({ id: 'alice-only' }))
  })

  it("another account's unsent rows block: nothing is sent, moved or wiped", async () => {
    const { store, remote, account, session, sync } = setup()
    await store.setOwner({ id: alice.id, email: alice.email, playerId: alice.id })
    await store.catchCreature('alice-only', 0, 1)
    session.id = bob.id
    expect(await account.decide(bob)).toEqual({ kind: 'other-owner', previous: { id: alice.id, email: alice.email, playerId: alice.id }, pending: 1 })
    // 同期係も送らない・読まない（持ち主とちがう）
    expect(await sync.flush({ force: true })).toMatchObject({ ok: false, reason: 'blocked', pending: 1 })
    expect(await sync.pullAndMerge()).toBe(false)
    expect(await account.adopt(bob, bob.id, 'move')).toBe(false)
    expect(remote.upserts).toEqual([])
    expect(remote.selects).toEqual([])
    expect(await store.outboxCount()).toBe(1)
    // 確認のあとで捨てれば B で始められる
    await account.discardOther()
    expect(await account.adopt(bob, bob.id, 'move')).toBe(true)
    expect(await store.getOwner()).toEqual({ id: bob.id, email: bob.email, playerId: bob.id })
    expect(remote.rows('creatures')).toEqual([])
  })

  it('a stale tab: phase user A but the browser session is B — nothing is sent or pulled, rows are kept', async () => {
    const { store, remote, sync } = setup()
    await store.setOwner({ id: alice.id, email: alice.email, playerId: alice.id })
    await store.catchCreature('alice-only', 0, 1)
    remote.sessionUserId = bob.id // 別のタブで B がログインした
    expect(await sync.flush({ force: true })).toMatchObject({ ok: false, reason: 'blocked', pending: 1 })
    expect(await sync.pullAndMerge()).toBe(false)
    expect(remote.upserts).toEqual([])
    expect(remote.selects).toEqual([])
    expect(await store.outboxCount()).toBe(1)
    expect(sync.retryDelay()).toBe(0)
  })

  it('the owner is checked again for every batch of a running send', async () => {
    const { store, remote, sync, session } = setup()
    await store.setOwner({ id: alice.id, email: alice.email, playerId: alice.id })
    await store.recordAnswer('q1', '日', 'read', true, 1)
    await store.catchCreature('x', 0, 1)
    remote.onUpsert = async () => {
      remote.onUpsert = undefined
      session.id = bob.id // 送っている途中でログインしている人が変わった
    }
    expect(await sync.flush({ force: true })).toMatchObject({ ok: false, reason: 'blocked', sent: 1, pending: 1 })
    expect(remote.rows('creatures')).toEqual([])
  })

  it('unowned leftovers on a device that was used for login are never offered to move', async () => {
    const { store, account } = setup()
    await store.setOwner({ id: alice.id, email: alice.email, playerId: alice.id })
    await store.wipeLocal() // A がログアウトした
    expect(await store.wasEverLoggedIn()).toBe(true)
    await store.catchCreature('stale-tab', 0, 1) // 古いタブが書いた残り（送れていない）
    expect(await account.decide(bob)).toEqual({ kind: 'other-owner', previous: null, pending: 1 })
    await store.removeOutbox((await store.outboxEntries()).map((e) => e.seq))
    expect(await account.decide(bob)).toEqual({ kind: 'fresh' })
    expect(await store.allCreatures()).toEqual([])
  })

  it('masks the email of the previous user', () => {
    expect(maskEmail('abcdef@gmail.com')).toBe('ab***@gmail.com')
    expect(maskEmail('a@x.jp')).toBe('a***@x.jp')
    expect(maskEmail(null)).toBe('まえの ひと')
  })

  it('move: merges the device records into the account and sends them', async () => {
    const { store, remote, account } = setup()
    remote.seed('creatures', [{ id: 'x', exp: 50, count: 2, first_caught_at: 5 }], alice.id)
    await store.chooseMonster('seiryu', 1)
    expect(await account.adopt(alice, alice.id, 'move')).toBe(true)
    expect(remote.rows('creatures').map((c) => c.id).sort()).toEqual(['seiryu', 'x'])
    expect((await store.allCreatures()).map((c) => c.id).sort()).toEqual(['seiryu', 'x'])
    expect(await store.outboxCount()).toBe(0)
  })

  it('discard: wipes the device and starts from the server records', async () => {
    const { store, remote, account } = setup()
    remote.seed('creatures', [{ id: 'x', exp: 50, count: 2, first_caught_at: 5 }], alice.id)
    await store.chooseMonster('seiryu', 1)
    expect(await account.adopt(alice, alice.id, 'discard')).toBe(true)
    expect(remote.rows('creatures').map((c) => c.id)).toEqual(['x'])
    expect((await store.allCreatures()).map((c) => c.id)).toEqual(['x'])
    expect(await store.getMonster()).toBeNull()
  })

  it('offline: does not become the owner, so it can be tried again', async () => {
    const { store, account } = setup({ online: false })
    await store.chooseMonster('seiryu', 1)
    expect(await account.adopt(alice, alice.id, 'move')).toBe(false)
    expect(await store.getOwner()).toBeNull()
    expect(await store.getMonster()).not.toBeNull()
  })
})

describe('logout', () => {
  it('sends what is left, wipes the device, then signs out', async () => {
    const { store, remote, auth, account } = setup()
    await account.adopt(alice, alice.id, 'move')
    await store.chooseMonster('seiryu', 1)
    expect(await account.logout()).toBe('done')
    expect(remote.rows('creatures')).toHaveLength(1)
    expect((await store.localPresence()).hasAny).toBe(false)
    expect(await store.getOwner()).toBeNull()
    expect(auth.calls.signOut).toBe(1)
  })

  it('offline: keeps everything and stays logged in', async () => {
    const { store, net, auth, account } = setup()
    await account.adopt(alice, alice.id, 'move')
    net.online = false
    await store.chooseMonster('seiryu', 1)
    expect(await account.logout()).toBe('offline')
    expect(await store.getMonster()).not.toBeNull()
    expect(await store.outboxCount()).toBeGreaterThan(0)
    expect(auth.calls.signOut).toBe(0)
  })

  it('an expired login says so instead of "offline"', async () => {
    const { store, remote, account } = setup()
    await account.adopt(alice, alice.id, 'move')
    await store.recordAnswer('q1', '日', 'read', true, 1)
    remote.onBeforeUpsert = () => {
      throw new RemoteError('temporary', 'JWT expired', { auth: true })
    }
    expect(await account.logout()).toBe('auth')
    expect(await store.outboxCount()).toBe(1)
  })

  it('a record saved during the logout send is sent too (not lost)', async () => {
    const { store, remote, account } = setup()
    await account.adopt(alice, alice.id, 'move')
    await store.recordAnswer('q1', '日', 'read', true, 1)
    remote.onUpsert = async () => {
      remote.onUpsert = undefined
      await store.recordAnswer('q2', '日', 'read', true, 2)
    }
    expect(await account.logout()).toBe('done')
    expect(remote.rows('question_stats').map((s) => s.id).sort()).toEqual(['q1', 'q2'])
  })

  it('only rows the server rejects are left: asks before throwing them away', async () => {
    const { store, remote, auth, account } = setup()
    await account.adopt(alice, alice.id, 'move')
    await store.recordAnswer('bad', '日', 'read', true, 1)
    remote.reject('question_stats', 'bad')
    expect(await account.logout()).toBe('dead-letter')
    expect(await store.deadLetterCount()).toBe(1)
    expect(auth.calls.signOut).toBe(0)
    expect(await account.logout({ discardDeadLetters: true })).toBe('done')
    expect(await store.deadLetterCount()).toBe(0)
    expect(auth.calls.signOut).toBe(1)
  })
})

describe('deleteAccount', () => {
  it('deletes on the server, wipes the device and signs out', async () => {
    const { store, auth, account } = setup()
    await store.chooseMonster('seiryu', 1)
    await account.deleteAccount()
    expect(auth.calls.deleteAccount).toBe(1)
    expect(await store.getMonster()).toBeNull()
    expect(auth.calls.signOut).toBe(1)
  })

  it('once deleted on the server, a failing local wipe is retried and the user is still signed out', async () => {
    const { store, auth, account } = setup()
    await store.chooseMonster('seiryu', 1)
    const real = store.wipeLocal.bind(store)
    const spy = vi.spyOn(store, 'wipeLocal').mockRejectedValueOnce(new Error('idb')).mockImplementation(real)
    await account.deleteAccount()
    expect(spy).toHaveBeenCalledTimes(2)
    expect(await store.getMonster()).toBeNull()
    expect(auth.calls.signOut).toBe(1)
  })

  it('keeps the device records when the server could not delete', async () => {
    const { store, auth, account } = setup()
    await store.chooseMonster('seiryu', 1)
    auth.failDelete = true
    await expect(account.deleteAccount()).rejects.toThrow()
    expect(await store.getMonster()).not.toBeNull()
    expect(auth.calls.signOut).toBe(0)
  })
})

describe('startSyncLoop', () => {
  afterEach(() => vi.useRealTimers())

  it('pulls first, sends every 5 s when something waits, on online and when hidden', async () => {
    vi.useFakeTimers()
    const { store, remote, net, sync } = setup({ online: false })
    await store.setOwner({ id: alice.id, email: alice.email, playerId: alice.id })
    const target = new EventTarget()
    const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' as DocumentVisibilityState })
    const stop = startSyncLoop({ sync, pullFirst: true, target: target as never, doc: doc as never })
    await vi.advanceTimersByTimeAsync(0)
    expect(remote.selects).toEqual([]) // オフラインなので読めない

    net.online = true
    target.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(0)
    expect(remote.selects.length).toBe(5)

    await store.recordAnswer('q1', '日', 'read', true, 1)
    await vi.advanceTimersByTimeAsync(4999)
    expect(remote.rows('question_stats')).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(remote.rows('question_stats')).toHaveLength(1)

    await store.recordAnswer('q2', '日', 'read', true, 1)
    doc.visibilityState = 'hidden'
    doc.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(0)
    expect(remote.rows('question_stats')).toHaveLength(2)

    stop()
    await store.recordAnswer('q3', '日', 'read', true, 1)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(remote.rows('question_stats')).toHaveLength(2)
  })
})

describe('players', () => {
  it('sends and reads only the rows of the player in the owner record', async () => {
    const { store, remote, sync } = setup()
    await store.setOwner({ id: alice.id, email: alice.email, playerId: 'p2' })
    await store.recordAnswer('q1', '日', 'read', true, 1)
    await sync.flush({ force: true })
    expect(remote.rows('question_stats', 'p2')).toHaveLength(1)
    expect(remote.rows('question_stats', alice.id)).toHaveLength(0)
    remote.seed('creatures', [{ id: 'p2-only', exp: 1, count: 1, first_caught_at: 1 }], 'p2')
    remote.seed('creatures', [{ id: 'p1-only', exp: 1, count: 1, first_caught_at: 1 }], alice.id)
    expect(await sync.pullAndMerge()).toBe(true)
    expect((await store.allCreatures()).map((c) => c.id)).toEqual(['p2-only'])
    // 持ち主と ちがう プレイヤーは 読まない
    expect(await sync.pullAndMerge(alice.id)).toBe(false)
  })

  it('creates players with a cleaned nickname and lists them in order', async () => {
    const { account } = setup()
    const a = await account.createPlayer(alice, '  たろう  ')
    const b = await account.createPlayer(alice, 'はなこはなこはなこ')
    expect(a.name).toBe('たろう')
    expect(b.name).toBe('はなこはなこはな')
    expect((await account.listPlayers(alice)).map((p) => p.name)).toEqual(['たろう', 'はなこはなこはな'])
    await expect(account.createPlayer(alice, '   ')).rejects.toThrow()
  })

  it('switching sends everything first, wipes, then reads the other player', async () => {
    const { store, remote, account } = setup()
    remote.seedPlayer(alice.id, 'たろう')
    remote.seedPlayer('p2', 'じろう')
    remote.seed('creatures', [{ id: 'byakko', exp: 9, count: 1, first_caught_at: 1 }], 'p2')
    expect(await account.adopt(alice, alice.id, 'move')).toBe(true)
    await store.chooseMonster('seiryu', 1)
    expect(await account.switchPlayer(alice, 'p2')).toBe('done')
    expect(remote.rows('creatures', alice.id).map((c) => c.id)).toEqual(['seiryu'])
    expect((await store.allCreatures()).map((c) => c.id)).toEqual(['byakko'])
    expect(await store.getOwner()).toEqual({ id: alice.id, email: alice.email, playerId: 'p2' })
    expect(await store.getPlayerName()).toBe('じろう')
  })

  it('switching offline keeps everything (nothing is wiped)', async () => {
    const { store, net, account } = setup()
    expect(await account.adopt(alice, alice.id, 'move')).toBe(true)
    net.online = false
    await store.chooseMonster('seiryu', 1)
    expect(await account.switchPlayer(alice, 'p2')).toBe('offline')
    expect(await store.getMonster()).not.toBeNull()
    expect((await store.getOwner())?.playerId).toBe(alice.id)
  })

  it('switching: when the other player cannot be read, the device is empty and it can be tried again', async () => {
    const { store, remote, account } = setup()
    remote.seedPlayer('p2', 'じろう')
    expect(await account.adopt(alice, alice.id, 'move')).toBe(true)
    remote.failSelect = true
    expect(await account.switchPlayer(alice, 'p2')).toBe('pull-failed')
    expect(await store.getOwner()).toBeNull()
    remote.failSelect = false
    expect(await account.adopt(alice, 'p2', 'move')).toBe(true)
  })

  it('deletes another player on the server, never the one in use', async () => {
    const { remote, account } = setup()
    remote.seedPlayer(alice.id, 'たろう')
    remote.seedPlayer('p2', 'じろう')
    expect(await account.adopt(alice, alice.id, 'move')).toBe(true)
    await expect(account.deletePlayer(alice, alice.id)).rejects.toThrow()
    await account.deletePlayer(alice, 'p2')
    expect((await account.listPlayers(alice)).map((p) => p.id)).toEqual([alice.id])
    expect(remote.deletedPlayers()).toEqual(['p2'])
  })

  it('a player deleted on the server: rows are neither sent nor set aside, and the caller is told', async () => {
    const store = createMemoryStore()
    const remote = createMemoryRemote()
    let told = 0
    const sync = createSync({ store, remote, online: () => true, sessionUserId: () => alice.id, onPlayerDeleted: () => told++ })
    remote.seedPlayer('p2', 'はな')
    await store.setOwner({ ...alice, playerId: 'p2' })
    await store.recordAnswer('q1', '日', 'read', true, 1)
    expect(await sync.flush({ force: true })).toMatchObject({ ok: true })
    expect(remote.ensured).toEqual(['p2'])
    await sync.flush({ force: true })
    expect(remote.ensured).toEqual(['p2']) // 1回 確かめたら つぎからは しない
    await remote.deletePlayer('p2')
    await store.recordAnswer('q2', '日', 'read', true, 1)
    expect(await sync.flush({ force: true })).toMatchObject({ ok: false, reason: 'deleted', pending: 1 })
    expect(told).toBe(1)
    expect(await store.deadLetterCount()).toBe(0)
    expect(remote.rows('question_stats', 'p2')).toEqual([])
    expect(sync.retryDelay()).toBe(0)
  })

  it('switching away from a deleted player discards its unsendable rows', async () => {
    const { store, remote, account } = setup()
    remote.seedPlayer('p2', 'はな')
    remote.seedPlayer('p3', 'じろう')
    expect(await account.adopt(alice, 'p2', 'move')).toBe(true)
    await remote.deletePlayer('p2')
    await store.recordAnswer('q1', '日', 'read', true, 1)
    expect(await account.switchPlayer(alice, 'p3')).toBe('done')
    expect((await store.getOwner())?.playerId).toBe('p3')
    expect(await store.outboxCount()).toBe(0)
  })

  it('cleans nicknames', () => {
    expect(cleanPlayerName('  a   b ')).toBe('a b')
    expect(cleanPlayerName('')).toBeNull()
    expect(cleanPlayerName('123456789')).toBe('12345678')
  })
})