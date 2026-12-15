import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryStore } from '../../src/storage/db'
import { createAccount } from '../../src/sync/account'
import { startSyncLoop } from '../../src/sync/loop'
import { createMemoryRemote } from '../../src/sync/memoryRemote'
import { createSync } from '../../src/sync/sync'
import { alice, bob, createFakeAuth } from './fakeAuth'

function setup(opts: { online?: boolean } = {}) {
  const store = createMemoryStore()
  const remote = createMemoryRemote()
  const net = { online: opts.online ?? true }
  const sync = createSync({ store, remote, online: () => net.online })
  const auth = createFakeAuth({ user: alice })
  const account = createAccount({ store, auth, sync })
  return { store, remote, net, sync, auth, account }
}

describe('first login', () => {
  it('asks only when the device has records and is not already this account', async () => {
    const { store, account } = setup()
    expect(await account.needsMigrationQuestion(alice)).toBe(false)
    await store.chooseMonster('seiryu', 1)
    expect(await account.needsMigrationQuestion(alice)).toBe(true)
    await account.adopt(alice, 'move')
    expect(await account.needsMigrationQuestion(alice)).toBe(false)
    expect(await account.isOwner(alice)).toBe(true)
    // 別の人なら（端末に記録があるので）聞く
    expect(await account.needsMigrationQuestion(bob)).toBe(true)
  })

  it('move: merges the device records into the account and sends them', async () => {
    const { store, remote, account } = setup()
    remote.seed('creatures', [{ id: 'x', exp: 50, count: 2, first_caught_at: 5 }])
    await store.chooseMonster('seiryu', 1)
    expect(await account.adopt(alice, 'move')).toBe(true)
    expect(remote.rows('creatures').map((c) => c.id).sort()).toEqual(['seiryu', 'x'])
    expect((await store.allCreatures()).map((c) => c.id).sort()).toEqual(['seiryu', 'x'])
    expect(await store.outboxCount()).toBe(0)
  })

  it('discard: wipes the device and starts from the server records', async () => {
    const { store, remote, account } = setup()
    remote.seed('creatures', [{ id: 'x', exp: 50, count: 2, first_caught_at: 5 }])
    await store.chooseMonster('seiryu', 1)
    expect(await account.adopt(alice, 'discard')).toBe(true)
    expect(remote.rows('creatures').map((c) => c.id)).toEqual(['x'])
    expect((await store.allCreatures()).map((c) => c.id)).toEqual(['x'])
    expect(await store.getMonster()).toBeNull()
  })

  it('offline: does not become the owner, so it can be tried again', async () => {
    const { store, account } = setup({ online: false })
    await store.chooseMonster('seiryu', 1)
    expect(await account.adopt(alice, 'move')).toBe(false)
    expect(await account.isOwner(alice)).toBe(false)
    expect(await store.getMonster()).not.toBeNull()
  })
})

describe('logout', () => {
  it('sends what is left, wipes the device, then signs out', async () => {
    const { store, remote, auth, account } = setup()
    await account.adopt(alice, 'move')
    await store.chooseMonster('seiryu', 1)
    expect(await account.logout()).toBe('done')
    expect(remote.rows('creatures')).toHaveLength(1)
    expect((await store.localPresence()).hasAny).toBe(false)
    expect(await store.getOwner()).toBeNull()
    expect(auth.calls.signOut).toBe(1)
  })

  it('offline: keeps everything and stays logged in', async () => {
    const { store, net, auth, account } = setup()
    await account.adopt(alice, 'move')
    net.online = false
    await store.chooseMonster('seiryu', 1)
    expect(await account.logout()).toBe('offline')
    expect(await store.getMonster()).not.toBeNull()
    expect(await store.outboxCount()).toBeGreaterThan(0)
    expect(auth.calls.signOut).toBe(0)
  })

  it('a record saved during the logout send is sent too (not lost)', async () => {
    const { store, remote, account } = setup()
    await account.adopt(alice, 'move')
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
    await account.adopt(alice, 'move')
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
