import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryStore, GUEST_OWNER, isGuestOwner, openStore, WriteBlockedError, type Store } from '../../src/storage/db'
import { readPersistRecord, requestPersist } from '../../src/storage/persist'

let n = 0
const uniqueName = () => `guest-test-${Date.now()}-${n++}`

describe.each([
  ['IndexedDB', async (): Promise<Store> => openStore(uniqueName())],
  ['memory', async (): Promise<Store> => createMemoryStore()],
])('guest owner and the write guard (%s)', (_label, make) => {
  it('claimForGuest makes the guest the owner without marking the device as used for login', async () => {
    const store = await make()
    expect(await store.claimForGuest()).toEqual({ kind: 'guest' })
    expect(isGuestOwner(await store.getOwner())).toBe(true)
    expect(await store.wasEverLoggedIn()).toBe(false)
    // 2回目も そのまま
    expect(await store.claimForGuest()).toEqual({ kind: 'guest' })
  })

  it('the write guard refuses play writes when the owner changed (another tab) and keeps the data', async () => {
    const store = await make()
    await store.claimForGuest()
    let expected = GUEST_OWNER.id
    const off = store.setWriteGuard((o) => o?.id === expected)
    await store.chooseMonster('seiryu', 1)
    await store.recordAnswer('q1', '日', 'read', true, 1)

    expected = 'user-alice' // この タブは alice だと 思って いる
    await expect(store.recordAnswer('q1', '日', 'read', true, 2)).rejects.toBeInstanceOf(WriteBlockedError)
    await expect(store.catchCreature('x', 0, 3)).rejects.toBeInstanceOf(WriteBlockedError)
    await expect(store.saveSound({ bgmOn: false, seOn: true, bgmVolume: 0.5, seVolume: 0.5 })).rejects.toBeInstanceOf(WriteBlockedError)
    // 読むのは とおる（getMonster は こわれて いなければ 書かない）
    expect(await store.getMonster()).toMatchObject({ species: 'seiryu' })
    expect((await store.getStats(['q1'])).get('q1')).toMatchObject({ right: 1 })
    expect(await store.allCreatures()).toHaveLength(1)

    off()
    await store.recordAnswer('q1', '日', 'read', true, 4)
    expect((await store.getStats(['q1'])).get('q1')).toMatchObject({ right: 2 })
  })

  it('resetAll (erase on the device) keeps the owner so the guest can play on', async () => {
    const store = await make()
    await store.claimForGuest()
    store.setWriteGuard(isGuestOwner)
    await store.chooseMonster('seiryu', 1)
    await store.resetAll()
    expect(await store.getMonster()).toBeNull()
    expect(isGuestOwner(await store.getOwner())).toBe(true)
    await store.chooseMonster('byakko', 2)
    expect(await store.getMonster()).toMatchObject({ species: 'byakko' })
  })
})

describe('requestPersist', () => {
  afterEach(() => vi.restoreAllMocks())

  it('asks the browser to keep the data and records the answer', async () => {
    const persist = vi.fn(async () => true)
    const persisted = vi.fn(async () => false)
    expect(await requestPersist({ persist, persisted }, () => 123)).toBe('granted')
    expect(persist).toHaveBeenCalledTimes(1)
    expect(readPersistRecord()).toEqual({ state: 'granted', at: 123 })
  })

  it('does not ask again when already persisted', async () => {
    const persist = vi.fn(async () => true)
    expect(await requestPersist({ persist, persisted: async () => true })).toBe('granted')
    expect(persist).not.toHaveBeenCalled()
  })

  it('records a refusal, an error and a browser without the API', async () => {
    expect(await requestPersist({ persist: async () => false }, () => 1)).toBe('denied')
    expect(readPersistRecord()?.state).toBe('denied')
    expect(
      await requestPersist({
        persist: async () => {
          throw new Error('x')
        },
      }),
    ).toBe('error')
    expect(await requestPersist(undefined)).toBe('unsupported')
    expect(readPersistRecord()?.state).toBe('unsupported')
  })

  it('openStore asks at app start', async () => {
    const persist = vi.fn(async () => true)
    Object.defineProperty(navigator, 'storage', { value: { persist, persisted: async () => false }, configurable: true })
    try {
      await openStore(uniqueName())
      await vi.waitFor(() => expect(persist).toHaveBeenCalled())
    } finally {
      delete (navigator as { storage?: unknown }).storage
    }
  })
})
