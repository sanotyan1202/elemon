import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryStore, GUEST_OWNER } from '../../src/storage/db'
import { createAccount, maskEmail } from '../../src/sync/account'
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
  const account = createAccount({ store, auth, sync })
  return { store, remote, net, sync, auth, account, session }
}

describe('first login', () => {
  it('links only records made before any login', async () => {
    const { store, account } = setup()
    expect(await account.decide(alice)).toEqual({ kind: 'fresh' })
    await store.chooseMonster('seiryu', 1)
    expect(await account.decide(alice)).toEqual({ kind: 'link' })
    await account.adopt(alice, 'move')
    expect(await account.decide(alice)).toEqual({ kind: 'owner' })
    expect(await store.getOwner()).toEqual({ id: alice.id, email: alice.email })
  })

  it("never offers another account's records: sent ones are wiped from the device", async () => {
    const { store, remote, account, session } = setup()
    // A の記録（送り終わっている）が残ったまま、セッションが切れて B がログインした場面
    await store.setOwner({ id: alice.id, email: alice.email })
    await store.catchCreature('alice-only', 0, 1)
    await store.removeOutbox((await store.outboxEntries()).map((e) => e.seq))
    session.id = bob.id
    const d = await account.decide(bob)
    expect(d).toEqual({ kind: 'other-wiped', previous: { id: alice.id, email: alice.email } })
    expect(await store.allCreatures()).toEqual([])
    expect(await store.getOwner()).toBeNull()
    const before = remote.upserts.length
    expect(await account.adopt(bob, 'move')).toBe(true)
    expect(remote.upserts.slice(before).flatMap((u) => u.rows)).not.toContainEqual(expect.objectContaining({ id: 'alice-only' }))
  })

  it("another account's unsent rows block: nothing is sent, moved or wiped", async () => {
    const { store, remote, account, session, sync } = setup()
    await store.setOwner({ id: alice.id, email: alice.email })
    await store.catchCreature('alice-only', 0, 1)
    session.id = bob.id
    expect(await account.decide(bob)).toEqual({ kind: 'other-owner', previous: { id: alice.id, email: alice.email }, pending: 1 })
    // 同期係も送らない・読まない（持ち主とちがう）
    expect(await sync.flush({ force: true })).toMatchObject({ ok: false, reason: 'blocked', pending: 1 })
    expect(await sync.pullAndMerge()).toBe(false)
    expect(await account.adopt(bob, 'move')).toBe(false)
    expect(remote.upserts).toEqual([])
    expect(remote.selects).toEqual([])
    expect(await store.outboxCount()).toBe(1)
    // 確認のあとで捨てれば B で始められる
    expect(await account.discardOtherAndAdopt(bob)).toBe(true)
    expect(await store.getOwner()).toEqual({ id: bob.id, email: bob.email })
    expect(remote.rows('creatures')).toEqual([])
  })

  it('a stale tab: phase user A but the browser session is B — nothing is sent or pulled, rows are kept', async () => {
    const { store, remote, sync } = setup()
    await store.setOwner({ id: alice.id, email: alice.email })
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
    await store.setOwner({ id: alice.id, email: alice.email })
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
    await store.setOwner({ id: alice.id, email: alice.email })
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
    expect(await store.getOwner()).toBeNull()
    expect(await store.getMonster()).not.toBeNull()
  })
})

describe('guest (no login)', () => {
  it('a fresh device becomes the guest; guest records are never sent', async () => {
    const { store, remote, sync, account } = setup()
    expect(await account.startGuest()).toEqual({ kind: 'guest' })
    expect(await store.getOwner()).toEqual(GUEST_OWNER)
    expect(await store.wasEverLoggedIn()).toBe(false)
    await store.chooseMonster('seiryu', 1)
    // ログインして いても、持ち主が ゲストの あいだは 送らない
    expect(await sync.flush({ force: true })).toMatchObject({ ok: false, reason: 'blocked' })
    expect(remote.upserts).toEqual([])
  })

  it('records made before the login feature are claimed as the guest', async () => {
    const { store, account } = setup()
    await store.chooseMonster('seiryu', 1)
    expect(await account.startGuest()).toEqual({ kind: 'guest' })
    expect(await store.getMonster()).not.toBeNull()
  })

  it('records of a logged-in owner are never claimed (the session ended)', async () => {
    const { store, account } = setup()
    await store.setOwner({ id: alice.id, email: alice.email })
    await store.chooseMonster('seiryu', 1)
    expect(await account.startGuest()).toEqual({ kind: 'owned', owner: { id: alice.id, email: alice.email }, pending: 2 })
    expect(await store.getOwner()).toEqual({ id: alice.id, email: alice.email })
    expect(await store.getMonster()).not.toBeNull()
    // 保護者が 確かめて 消せば ゲストで はじめられる
    expect(await account.discardAndStartGuest()).toEqual({ kind: 'guest' })
    expect(await store.getMonster()).toBeNull()
    expect(await store.getOwner()).toEqual(GUEST_OWNER)
  })

  it('unowned unsent leftovers on a device used for login are set aside (not mixed into the guest), and the guest plays on', async () => {
    const { store, remote, account, session } = setup()
    await store.setOwner({ id: alice.id, email: alice.email })
    await store.wipeLocal() // alice が ログアウトした
    await store.catchCreature('stale-tab', 0, 1) // 古いタブが 書いた 残り（送れて いない）
    expect(await account.startGuest()).toEqual({ kind: 'guest' })
    expect(await store.allCreatures()).toEqual([])
    expect(await store.outboxCount()).toBe(0)
    const o = await store.orphans()
    expect(o?.owner).toEqual({ id: alice.id, email: alice.email })
    expect(o?.rows.map((r) => r.key)).toEqual(['stale-tab'])

    // ゲストで あそんで、ほかの 人（bob）で むすびつけても あずかりは 送らない
    await store.chooseMonster('seiryu', 2)
    session.id = bob.id
    expect(await account.adopt(bob, 'move')).toBe(true)
    expect(remote.rows('creatures').map((c) => c.id)).toEqual(['seiryu'])
    expect(await store.orphans()).not.toBeNull()
  })

  it('set-aside records are sent when their owner logs in again', async () => {
    const { store, remote, account } = setup()
    await store.setOwner({ id: alice.id, email: alice.email })
    await store.wipeLocal()
    await store.catchCreature('stale-tab', 0, 1)
    await account.startGuest()
    expect(await account.adopt(alice, 'move')).toBe(true)
    expect(remote.rows('creatures').map((c) => c.id)).toEqual(['stale-tab'])
    expect(await store.orphans()).toBeNull()
  })

  it('set-aside records can be discarded and survive a logout wipe until then', async () => {
    const { store, account } = setup()
    await store.setOwner({ id: alice.id, email: alice.email })
    await store.wipeLocal()
    await store.catchCreature('stale-tab', 0, 1)
    await account.startGuest()
    await store.resetAll()
    expect(await store.orphans()).not.toBeNull()
    await store.discardOrphans()
    expect(await store.orphans()).toBeNull()
  })

  it('unowned leftovers that were already sent are just wiped', async () => {
    const { store, account } = setup()
    await store.setOwner({ id: alice.id, email: alice.email })
    await store.wipeLocal()
    await store.catchCreature('stale-tab', 0, 1)
    await store.removeOutbox((await store.outboxEntries()).map((e) => e.seq))
    expect(await account.startGuest()).toEqual({ kind: 'guest' })
    expect(await store.allCreatures()).toEqual([])
    expect(await store.orphans()).toBeNull()
  })

  it('discard (use the account records) reads the server first: if it cannot, the guest records stay', async () => {
    const { store, remote, account } = setup()
    await account.startGuest()
    await store.chooseMonster('seiryu', 1)
    remote.failSelect = true
    expect(await account.adopt(alice, 'discard')).toBe(false)
    expect(await store.getMonster()).toMatchObject({ species: 'seiryu' })
    expect(await store.getOwner()).toEqual(GUEST_OWNER)
    remote.failSelect = false
    remote.seed('creatures', [{ id: 'x', exp: 1, count: 1, first_caught_at: 1 }])
    expect(await account.adopt(alice, 'discard')).toBe(true)
    expect((await store.allCreatures()).map((c) => c.id)).toEqual(['x'])
  })

  it('after logout the device starts again as a fresh guest', async () => {
    const { store, account } = setup()
    await account.adopt(alice, 'move')
    await store.chooseMonster('seiryu', 1)
    expect(await account.logout()).toBe('done')
    expect(await account.startGuest()).toEqual({ kind: 'guest' })
    expect((await store.localPresence()).hasAny).toBe(false)
    expect(await store.getOwner()).toEqual(GUEST_OWNER)
  })

  it('linking: guest records go to an account; empty server → upload bound to the account', async () => {
    const { store, remote, account } = setup()
    await account.startGuest()
    await store.chooseMonster('seiryu', 1)
    await store.recordAnswer('q1', '日', 'read', true, 2)
    expect(await account.decide(alice)).toEqual({ kind: 'link' })
    expect(await account.remoteSummary()).toEqual({ empty: true, creatures: 0, stages: 0, tests: 0 })
    expect(await account.adopt(alice, 'move')).toBe(true)
    expect(await store.getOwner()).toEqual({ id: alice.id, email: alice.email })
    expect(remote.rows('creatures').map((c) => c.id)).toEqual(['seiryu'])
    expect(remote.rows('question_stats').map((s) => s.id)).toEqual(['q1'])
    expect(await store.outboxCount()).toBe(0)
  })

  it('linking: the server summary counts caught monsters (not met ones), stages and tests', async () => {
    const { remote, account } = setup()
    remote.seed('creatures', [
      { id: 'x', exp: 1, count: 1, first_caught_at: 1 },
      { id: 'met:y', exp: 0, count: 0, first_caught_at: 2 },
    ])
    await account.startGuest()
    expect(await account.remoteSummary()).toEqual({ empty: false, creatures: 1, stages: 0, tests: 0 })
  })

  it('a guest with no records links like a fresh device', async () => {
    const { account } = setup()
    await account.startGuest()
    expect(await account.decide(alice)).toEqual({ kind: 'fresh' })
    expect(await account.adopt(alice, 'move')).toBe(true)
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

  it('an expired login says so instead of "offline"', async () => {
    const { store, remote, account } = setup()
    await account.adopt(alice, 'move')
    await store.recordAnswer('q1', '日', 'read', true, 1)
    remote.onBeforeUpsert = () => {
      throw new RemoteError('temporary', 'JWT expired', { auth: true })
    }
    expect(await account.logout()).toBe('auth')
    expect(await store.outboxCount()).toBe(1)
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
    await store.setOwner({ id: alice.id, email: alice.email })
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
