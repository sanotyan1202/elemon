import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import App from '../../src/App'
import { createMemoryStore, GUEST_OWNER, openStore, type Store } from '../../src/storage/db'
import type { AuthInitResult } from '../../src/sync/auth'
import { createMemoryRemote } from '../../src/sync/memoryRemote'
import { GUEST_DATA_LOGIN, GUEST_DATA_STATUS } from '../../src/ui/screens/ParentArea'
import { alice, bob, createFakeAuth } from '../sync/fakeAuth'
import { answerGate, openParentArea } from './gateHelper'
import { makeTestContext, settled, stagesFixture, withMonster } from './testContext'

beforeEach(() => {
  window.location.hash = '#/'
  try {
    localStorage.clear()
  } catch {
    // なにもしない
  }
})

afterEach(() => vi.restoreAllMocks())

async function renderApp(opts: { store?: Store; init?: AuthInitResult; online?: boolean } = {}) {
  const store = opts.store ?? (await openStore('test-account-' + Math.random()))
  const auth = createFakeAuth(opts.init ?? { user: null })
  const remote = createMemoryRemote()
  const net = { online: opts.online ?? true }
  const user = userEvent.setup()
  const mount = () => render(<App context={makeTestContext(store, { account: { auth, remote, online: () => net.online } })} />)
  return { store, auth, remote, net, user, mount }
}

/** ゲストで あそんで いた 端末（モンスターを えらんで ある） */
async function guestStore(): Promise<Store> {
  const store = await openStore('test-account-' + Math.random())
  await store.claimForGuest()
  return withMonster(store)
}

const pastGuard = () => new Promise((r) => setTimeout(r, 450))

// ---- ゲスト（ログインなし） ----

test('first launch: no login screen — choose a monster and play as a guest without any network call', async () => {
  const persist = vi.fn(async () => true)
  Object.defineProperty(navigator, 'storage', { value: { persist, persisted: async () => false }, configurable: true })
  try {
    const { store, auth, remote, user, mount } = await renderApp()
    mount()
    await waitFor(() => expect(window.location.hash).toBe('#/choose'))
    expect(screen.queryByRole('button', { name: 'Googleで ログイン' })).not.toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: 'seiryu' }))
    await pastGuard()
    await user.click(screen.getByRole('button', { name: 'きめる' }))
    expect(await screen.findByRole('link', { name: 'ステージ' })).toBeInTheDocument()
    expect(await store.getOwner()).toEqual(GUEST_OWNER)
    expect(await store.getMonster()).toMatchObject({ species: 'seiryu' })
    // さいしょの 記録で ブラウザに「けさないで」と たのむ
    await waitFor(() => expect(persist).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 50))
    expect(remote.selects).toEqual([])
    expect(remote.upserts).toEqual([])
    expect(auth.calls.signIn).toBe(0)
  } finally {
    delete (navigator as { storage?: unknown }).storage
  }
})

test('a guest can open other pages (settings) without logging in', async () => {
  window.location.hash = '#/settings'
  const { mount } = await renderApp({ store: await guestStore() })
  mount()
  expect(await screen.findByRole('heading', { name: 'せってい' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Googleで ログイン' })).not.toBeInTheDocument()
})

test('the privacy policy and terms say guest records stay on the device and login is for parents', async () => {
  window.location.hash = '#/privacy'
  const { user, mount } = await renderApp()
  mount()
  expect(await screen.findByRole('heading', { name: 'プライバシーポリシー' })).toBeInTheDocument()
  expect(screen.getByText(/したがき（案）/)).toBeInTheDocument()
  expect(screen.getByText(/だけに ほぞんします。サーバーには おくりません/)).toBeInTheDocument()
  expect(screen.getByText(/ほごしゃの かたが ログインした とき$/)).toBeInTheDocument()
  expect(screen.getByText(/日本（東京）に ある サーバー/)).toBeInTheDocument()
  expect(screen.getByText(/表示名と プロフィール しゃしん/)).toBeInTheDocument()
  expect(screen.getAllByText(/IP アドレス/).length).toBeGreaterThan(0)
  const contact = screen.getAllByRole('link', { name: 'https://github.com/sanotyan1202/elemon/issues' })[0]
  expect(contact).toHaveAttribute('href', 'https://github.com/sanotyan1202/elemon/issues')
  expect(screen.getAllByRole('link', { name: 'sanosgames2026@gmail.com' })[0]).toHaveAttribute('href', 'mailto:sanosgames2026@gmail.com')
  // そとへの リンクは 保護者の 確かめの おく
  const open = vi.spyOn(window, 'open').mockImplementation(() => null)
  await user.click(contact)
  expect(screen.getByRole('dialog', { name: 'ほごしゃの かくにん' })).toBeInTheDocument()
  await answerGate(user, false)
  expect(open).not.toHaveBeenCalled()

  window.location.hash = '#/terms'
  expect(await screen.findByRole('heading', { name: 'りようきやく' })).toBeInTheDocument()
  expect(screen.getByText(/ログインしなくても ぜんぶ あそべます/)).toBeInTheDocument()
})

test('parent area for a guest: data status, persistence and the Google login (behind the gate)', async () => {
  window.location.hash = '#/settings'
  const { auth, user, mount } = await renderApp({ store: await guestStore() })
  mount()
  await openParentArea(user)
  expect(screen.getByText(GUEST_DATA_STATUS + GUEST_DATA_LOGIN)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'きろくを ぜんぶ けす' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'ログアウト' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Googleで ログイン' }))
  expect(auth.calls.signIn).toBe(1)
})

test('parent area offline: the login button asks to connect first', async () => {
  window.location.hash = '#/settings'
  const { auth, user, mount } = await renderApp({ store: await guestStore(), online: false })
  mount()
  await openParentArea(user)
  await user.click(screen.getByRole('button', { name: 'Googleで ログイン' }))
  expect(screen.getByRole('alert')).toHaveTextContent('ネットに つながってから ログインしてください')
  expect(auth.calls.signIn).toBe(0)
})

test('the iPhone home-screen login note is only in the parent area', async () => {
  Object.defineProperty(window.navigator, 'standalone', { value: true, configurable: true })
  try {
    const { user, mount } = await renderApp({ store: await guestStore() })
    mount()
    expect(await screen.findByRole('link', { name: 'ステージ' })).toBeInTheDocument()
    expect(screen.queryByText(/Safari で ひらいて ログインしてください/)).not.toBeInTheDocument()
    window.location.hash = '#/settings'
    await openParentArea(user)
    expect(screen.getByText(/iPhone の ホームがめんの アプリから ログインできない ときは、Safari で ひらいて ログインしてください/)).toBeInTheDocument()
  } finally {
    delete (window.navigator as { standalone?: boolean }).standalone
  }
})

test('a failed Google login says so and the child keeps playing as a guest', async () => {
  const { mount } = await renderApp({ store: await guestStore(), init: { user: null, error: 'login-failed' } })
  mount()
  expect(await screen.findByText('ログイン できなかったよ。もういちど ためしてね')).toBeInTheDocument()
  expect(await screen.findByRole('link', { name: 'ステージ' })).toBeInTheDocument()
})

test('a store that cannot keep records warns, then the guest plays', async () => {
  const { user, mount } = await renderApp({ store: createMemoryStore() })
  mount()
  expect(await screen.findByRole('alert')).toHaveTextContent('きろくを のこせないよ')
  await user.click(screen.getByRole('button', { name: 'わかった、つづける' }))
  await waitFor(() => expect(window.location.hash).toBe('#/choose'))
})

// ---- ホームの 小さな おしらせ ----

test('a guest sees the gentle reminder after the first boss, can close it, and it does not block play', async () => {
  const store = await guestStore()
  await store.recordBoss(stagesFixture[0].bossId, 5, 5, 2)
  const { user, mount } = await renderApp({ store })
  mount()
  expect(await screen.findByText('おうちの ひとに 『データの ほぞん』を たのんでね')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'ステージ' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'おしらせを とじる' }))
  expect(screen.queryByText('おうちの ひとに 『データの ほぞん』を たのんでね')).not.toBeInTheDocument()
})

test('no reminder for a guest who just started, nor for a logged-in player', async () => {
  const guest = await renderApp({ store: await guestStore() })
  const view = guest.mount()
  expect(await screen.findByRole('link', { name: 'ステージ' })).toBeInTheDocument()
  await settled()
  expect(screen.queryByText(/データの ほぞん』を たのんでね/)).not.toBeInTheDocument()
  view.unmount()

  const store = await withMonster(await openStore('test-account-' + Math.random()))
  await store.setOwner(alice)
  await store.recordBoss(stagesFixture[0].bossId, 5, 5, 2)
  const r = await renderApp({ store, init: { user: alice } })
  r.mount()
  expect(await screen.findByRole('link', { name: 'ステージ' })).toBeInTheDocument()
  await settled()
  expect(screen.queryByText(/データの ほぞん』を たのんでね/)).not.toBeInTheDocument()
})

// ---- 保護者の ログイン（ゲストの 記録を むすびつける） ----

test('a returning user goes straight to the game and syncs in the background', async () => {
  const store = await withMonster(await openStore('test-account-' + Math.random()))
  await store.setOwner(alice)
  const { remote, mount } = await renderApp({ store, init: { user: alice } })
  mount()
  await settled()
  expect(await screen.findByRole('link', { name: 'ステージ' })).toBeInTheDocument()
  await waitFor(() => expect(remote.selects).toHaveLength(5))
  await waitFor(() => expect(remote.rows('creatures')).toHaveLength(1))
})

test('linking a guest to an account with an empty server uploads the device records without asking', async () => {
  const store = await guestStore()
  await store.recordAnswer('q1', '日', 'read', true, 3)
  const { remote, mount } = await renderApp({ store, init: { user: alice } })
  mount()
  expect(await screen.findByRole('link', { name: 'ステージ' })).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'この アカウントには もう きろくが あります' })).not.toBeInTheDocument()
  expect(await store.getOwner()).toEqual(alice)
  await waitFor(() => expect(remote.rows('creatures').map((c) => c.id)).toEqual(['seiryu']))
  expect(remote.rows('question_stats').map((s) => s.id)).toEqual(['q1'])
  expect(await store.getMonster()).toMatchObject({ species: 'seiryu' })
})

test('linking to an account that has records asks the parent; あわせる merges both', async () => {
  const store = await guestStore()
  const { remote, user, mount } = await renderApp({ store, init: { user: alice } })
  remote.seed('creatures', [{ id: 'g1-01', exp: 30, count: 1, first_caught_at: 5 }])
  mount()
  expect(await screen.findByRole('heading', { name: 'この アカウントには もう きろくが あります' })).toBeInTheDocument()
  expect(screen.getByText('alice@example.com')).toBeInTheDocument()
  // まだ 何も 送らない・まぜない
  expect(remote.upserts).toEqual([])
  expect(await store.getOwner()).toEqual(GUEST_OWNER)
  await user.click(screen.getByRole('button', { name: 'この たんまつの きろくも アカウントに あわせる' }))
  expect(await screen.findByRole('link', { name: 'ステージ' })).toBeInTheDocument()
  expect(remote.rows('creatures').map((c) => c.id).sort()).toEqual(['g1-01', 'seiryu'])
  expect(await store.getOwner()).toEqual(alice)
})

test('linking to an account that has records: the account records can replace the device ones after a confirmation', async () => {
  const store = await guestStore()
  const { remote, user, mount } = await renderApp({ store, init: { user: alice } })
  remote.seed('creatures', [{ id: 'g1-01', exp: 30, count: 1, first_caught_at: 5 }])
  mount()
  await user.click(await screen.findByRole('button', { name: 'アカウントの きろくで つづける（この たんまつの きろくは けす）' }))
  expect(await store.getMonster()).not.toBeNull()
  await pastGuard()
  await user.click(screen.getByRole('button', { name: 'けして アカウントの きろくで つづける' }))
  await waitFor(async () => expect(await store.getOwner()).toEqual(alice))
  expect((await store.allCreatures()).map((c) => c.id)).toEqual(['g1-01'])
  expect(remote.rows('creatures').map((c) => c.id)).toEqual(['g1-01'])
})

test('linking to an account that has records: ログインを やめる goes back to the guest with nothing sent or lost', async () => {
  const store = await guestStore()
  const { remote, auth, user, mount } = await renderApp({ store, init: { user: alice } })
  remote.seed('creatures', [{ id: 'g1-01', exp: 30, count: 1, first_caught_at: 5 }])
  mount()
  await user.click(await screen.findByRole('button', { name: 'ログインを やめる（この たんまつの きろくは そのまま）' }))
  expect(await screen.findByRole('link', { name: 'ステージ' })).toBeInTheDocument()
  expect(auth.calls.signOut).toBe(1)
  expect(await store.getOwner()).toEqual(GUEST_OWNER)
  expect(await store.getMonster()).toMatchObject({ species: 'seiryu' })
  expect(remote.upserts).toEqual([])
})

test('linking while the server cannot be reached can be retried or cancelled back to the guest', async () => {
  const store = await guestStore()
  const { net, remote, user, mount } = await renderApp({ store, init: { user: alice }, online: false })
  mount()
  expect(await screen.findByRole('alert')).toHaveTextContent('サーバーと つながらなかったよ')
  await user.click(screen.getByRole('button', { name: 'ログインを やめる' }))
  expect(await screen.findByRole('link', { name: 'ステージ' })).toBeInTheDocument()
  expect(await store.getOwner()).toEqual(GUEST_OWNER)
  expect(remote.selects).toEqual([])
  void net
})

test('first login on an empty device with a new account starts with the monster choice', async () => {
  const { store, mount } = await renderApp({ init: { user: alice } })
  mount()
  await waitFor(() => expect(window.location.hash).toBe('#/choose'))
  expect(await store.getOwner()).toEqual(alice)
})

test('first login while the server cannot be reached offers to try again', async () => {
  const { net, remote, user, mount } = await renderApp({ init: { user: alice }, online: false })
  mount()
  expect(await screen.findByRole('alert')).toHaveTextContent('サーバーと つながらなかったよ')
  net.online = true
  await user.click(screen.getByRole('button', { name: 'もういちど' }))
  await waitFor(() => expect(window.location.hash).toBe('#/choose'))
  expect(remote.selects).toHaveLength(5)
})

// ---- ほかの 人の 記録（まぜない） ----

test("another account's sent records are wiped without asking, and none reach the new account", async () => {
  const store = await withMonster(await openStore('test-account-' + Math.random()))
  await store.setOwner(alice)
  await store.removeOutbox((await store.outboxEntries()).map((e) => e.seq)) // A のぶんは送り終わっている
  const { remote, mount } = await renderApp({ store, init: { user: bob } })
  mount()
  expect(await screen.findByText('まえの ひとの きろくは サーバーに あるので、この たんまつから けしたよ')).toBeInTheDocument()
  await waitFor(() => expect(window.location.hash).toBe('#/choose'))
  expect(await store.getOwner()).toEqual(bob)
  expect(await store.getMonster()).toBeNull()
  expect(remote.upserts.flatMap((u) => u.rows)).not.toContainEqual(expect.objectContaining({ id: 'seiryu' }))
})

test("another account's unsent records block: nothing is moved, sent or wiped until confirmed", async () => {
  const store = await withMonster(await openStore('test-account-' + Math.random()))
  await store.setOwner(alice)
  const pending = await store.outboxCount()
  const { remote, auth, user, mount } = await renderApp({ store, init: { user: bob } })
  mount()
  expect(await screen.findByText('この たんまつには al***@example.com の おくれて いない きろくが あるよ')).toBeInTheDocument()
  expect(remote.upserts).toEqual([])
  expect(remote.selects).toEqual([])
  expect(await store.outboxCount()).toBe(pending)
  expect(await store.getOwner()).toEqual(alice)

  // 前の人でログインしなおす → 端末はそのまま、ゲストには しない（ログインが きれた 画面）
  await user.click(screen.getByRole('button', { name: 'al***@example.comで ログインしなおす' }))
  expect(await screen.findByRole('heading', { name: 'ログインが きれたよ' })).toBeInTheDocument()
  expect(auth.calls.signOut).toBe(1)
  expect(await store.getOwner()).toEqual(alice)
  expect(await store.getMonster()).not.toBeNull()
  expect(await store.outboxCount()).toBe(pending)
})

test("another account's unsent records can be thrown away after a confirmation showing the count", async () => {
  const store = await withMonster(await openStore('test-account-' + Math.random()))
  await store.setOwner(alice)
  const pending = await store.outboxCount()
  const { remote, user, mount } = await renderApp({ store, init: { user: bob } })
  mount()
  await user.click(await screen.findByRole('button', { name: 'おくれて いない きろくを すてる…' }))
  await pastGuard()
  await user.click(screen.getByRole('button', { name: `おくれて いない きろく ${pending}こを すてて つづける` }))
  await waitFor(() => expect(window.location.hash).toBe('#/choose'))
  expect(await store.getOwner()).toEqual(bob)
  expect(remote.rows('creatures')).toEqual([])
})

test('a login in another tab as a different user starts over for that user', async () => {
  const store = await withMonster(await openStore('test-account-' + Math.random()))
  await store.setOwner(alice)
  // オフラインなので A の記録（chooseMonster の分）は送られずに残る
  const { auth, mount } = await renderApp({ store, init: { user: alice }, online: false })
  mount()
  expect(await screen.findByRole('link', { name: 'ステージ' })).toBeInTheDocument()
  auth.signInElsewhere(alice) // 同じ人（セッション更新）は何もしない
  auth.signInElsewhere(bob)
  expect(await screen.findByText(/おくれて いない きろくが あるよ/)).toBeInTheDocument()
})

test('losing the session stops at "ログインが きれたよ": the records are not mixed into a guest; the parent can log in again', async () => {
  const store = await withMonster(await openStore('test-account-' + Math.random()))
  await store.setOwner(alice)
  const { auth, user, mount } = await renderApp({ store, init: { user: alice } })
  mount()
  expect(await screen.findByRole('link', { name: 'ステージ' })).toBeInTheDocument()
  auth.expire()
  expect(await screen.findByRole('heading', { name: 'ログインが きれたよ' })).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'ステージ' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Googleで ログイン' })).not.toBeInTheDocument()
  expect(await store.getOwner()).toEqual(alice)
  await user.click(screen.getByRole('button', { name: 'ほごしゃの かたへ' }))
  await answerGate(user)
  await user.click(screen.getByRole('button', { name: 'Googleで ログイン' }))
  expect(auth.calls.signIn).toBe(1)
})

test('after the session ended, the parent can erase the device records and start a guest', async () => {
  const store = await withMonster(await openStore('test-account-' + Math.random()))
  await store.setOwner(alice)
  await store.removeOutbox((await store.outboxEntries()).map((e) => e.seq))
  const { user, mount } = await renderApp({ store })
  mount()
  expect(await screen.findByRole('heading', { name: 'ログインが きれたよ' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'ほごしゃの かたへ' }))
  await answerGate(user)
  await user.click(screen.getByRole('button', { name: 'この たんまつの きろくを けして、ログインしないで あそぶ…' }))
  expect(screen.getByText(/サーバーの きろくは のこるので/)).toBeInTheDocument()
  await pastGuard()
  await user.click(screen.getByRole('button', { name: 'けして はじめる' }))
  await waitFor(() => expect(window.location.hash).toBe('#/choose'))
  expect(await store.getOwner()).toEqual(GUEST_OWNER)
})

// ---- ログイン中の 保護者の 画面 ----

async function loggedInAtParentArea(opts: { online?: boolean } = {}) {
  window.location.hash = '#/settings'
  const store = await withMonster(await openStore('test-account-' + Math.random()))
  await store.setOwner(alice)
  const r = await renderApp({ store, init: { user: alice }, online: opts.online })
  r.mount()
  await screen.findByRole('heading', { name: 'せってい' })
  expect(screen.queryByRole('button', { name: 'ログアウト' })).not.toBeInTheDocument()
  await openParentArea(r.user)
  return r
}

test('the parent area shows the account instead of erasing local records', async () => {
  await loggedInAtParentArea()
  expect(screen.getByText('alice@example.com')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'ログアウト' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'アカウントを けす' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'きろくを ぜんぶ けす' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Googleで ログイン' })).not.toBeInTheDocument()
})

test('logout offline stops and keeps the records', async () => {
  const { store, auth, user } = await loggedInAtParentArea({ online: false })
  await store.recordAnswer('q1', '日', 'read', true, 1)
  await user.click(screen.getByRole('button', { name: 'ログアウト' }))
  expect(await screen.findByText('ネットに つながってから ログアウトしてね')).toBeInTheDocument()
  expect(await store.getMonster()).not.toBeNull()
  expect(await store.outboxCount()).toBeGreaterThan(0)
  expect(auth.calls.signOut).toBe(0)
})

test('logout online sends everything, wipes the device and starts a fresh guest', async () => {
  const { store, remote, auth, user } = await loggedInAtParentArea()
  await store.recordAnswer('q1', '日', 'read', true, 1)
  await user.click(screen.getByRole('button', { name: 'ログアウト' }))
  await waitFor(() => expect(window.location.hash).toBe('#/choose'))
  expect(await screen.findByRole('heading', { name: 'どの なかまに する？' })).toBeInTheDocument()
  expect(remote.rows('question_stats')).toHaveLength(1)
  expect((await store.localPresence()).hasAny).toBe(false)
  expect(await store.getOwner()).toEqual(GUEST_OWNER)
  expect(auth.calls.signOut).toBe(1)
})

test('logout with only rows the server rejects offers to throw them away', async () => {
  const { store, remote, auth, user } = await loggedInAtParentArea()
  remote.reject('question_stats', 'bad')
  await store.recordAnswer('bad', '日', 'read', true, 1)
  await user.click(screen.getByRole('button', { name: 'ログアウト' }))
  const discard = await screen.findByRole('button', { name: 'おくれない きろくを すてて ログアウト' })
  expect(auth.calls.signOut).toBe(0)
  await user.click(discard)
  await waitFor(() => expect(window.location.hash).toBe('#/choose'))
  expect(auth.calls.signOut).toBe(1)
})

test('deleting the account asks twice, then deletes, wipes and starts a fresh guest', async () => {
  const { store, auth, user } = await loggedInAtParentArea()
  await user.click(screen.getByRole('button', { name: 'アカウントを けす' }))
  expect(screen.getByText(/ほんとうに けす？ サーバーの きろくも/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'やめる' }))
  expect(auth.calls.deleteAccount).toBe(0)

  await user.click(screen.getByRole('button', { name: 'アカウントを けす' }))
  await pastGuard()
  await user.click(screen.getByRole('button', { name: 'けす' }))
  expect(screen.getByText('さいごの かくにん')).toBeInTheDocument()
  expect(auth.calls.deleteAccount).toBe(0)
  await pastGuard()
  await user.click(screen.getByRole('button', { name: 'アカウントを ぜんぶ けす' }))
  await waitFor(() => expect(window.location.hash).toBe('#/choose'))
  expect(auth.calls.deleteAccount).toBe(1)
  expect(await store.getMonster()).toBeNull()
  expect(await store.getOwner()).toEqual(GUEST_OWNER)
  expect(auth.calls.signOut).toBe(1)
})

test('when the server cannot delete the account, nothing on the device is lost', async () => {
  const { store, auth, user } = await loggedInAtParentArea()
  auth.failDelete = true
  await user.click(screen.getByRole('button', { name: 'アカウントを けす' }))
  await pastGuard()
  await user.click(screen.getByRole('button', { name: 'けす' }))
  await pastGuard()
  await user.click(screen.getByRole('button', { name: 'アカウントを ぜんぶ けす' }))
  expect(await screen.findByText('けせなかったよ。ネットに つながって いるか たしかめてね')).toBeInTheDocument()
  expect(await store.getMonster()).not.toBeNull()
  expect(auth.calls.signOut).toBe(0)
})

test('the credits page explains what is stored and links to the policies', async () => {
  window.location.hash = '#/credits'
  const { mount } = await renderApp({ store: await guestStore() })
  mount()
  expect(await screen.findByRole('heading', { name: 'きろくと プライバシー' })).toBeInTheDocument()
  expect(screen.getByText(/この たんまつだけに/)).toBeInTheDocument()
  expect(screen.getByText(/アカウントを けす/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'プライバシーポリシー' })).toHaveAttribute('href', '#/privacy')
  expect(screen.getByRole('link', { name: 'りようきやく' })).toHaveAttribute('href', '#/terms')
})

// ---- レビューの 指摘への テスト ----

async function chooseSeiryu(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'seiryu' }))
  await pastGuard()
  await user.click(screen.getByRole('button', { name: 'きめる' }))
  expect(await screen.findByRole('link', { name: 'ステージ' })).toBeInTheDocument()
}

test('unsent leftovers of a logged-out user do not block the child: they are set aside, and the parent decides behind the gate', async () => {
  const store = await openStore('test-account-' + Math.random())
  await store.setOwner(alice)
  await store.wipeLocal() // alice が ログアウトした
  await store.catchCreature('stale-tab', 0, 1) // 古いタブの 送れて いない 残り
  const { user, auth, mount } = await renderApp({ store })
  mount()
  await waitFor(() => expect(window.location.hash).toBe('#/choose'))
  expect(screen.queryByText(/おくれて いない きろくが あるよ/)).not.toBeInTheDocument()
  await chooseSeiryu(user)
  expect(await screen.findByText('おうちの ひとを よんでね')).toBeInTheDocument()

  window.location.hash = '#/settings'
  await openParentArea(user)
  expect(screen.getByText(/al\*\*\*@example.com の、サーバーに おくれて いない きろくが 1こ/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Googleで ログイン' }))
  expect(auth.calls.signIn).toBe(1)
  await user.click(screen.getByRole('button', { name: 'あずかって いる きろくを すてる…' }))
  await pastGuard()
  await user.click(screen.getByRole('button', { name: 'すてる' }))
  await waitFor(async () => expect(await store.orphans()).toBeNull())
  expect(await store.getMonster()).toMatchObject({ species: 'seiryu' })
})

test('choosing the account records when the server then cannot be read keeps the guest records and says so', async () => {
  const store = await guestStore()
  const { remote, user, mount } = await renderApp({ store, init: { user: alice } })
  remote.seed('creatures', [{ id: 'g1-01', exp: 30, count: 1, first_caught_at: 5 }])
  mount()
  await user.click(await screen.findByRole('button', { name: 'アカウントの きろくで つづける（この たんまつの きろくは けす）' }))
  remote.failSelect = true
  await pastGuard()
  await user.click(screen.getByRole('button', { name: 'けして アカウントの きろくで つづける' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('サーバーと つながらなかったよ')
  expect(screen.getByText('この たんまつの きろくは そのままだよ')).toBeInTheDocument()
  expect(await store.getMonster()).toMatchObject({ species: 'seiryu' })
  await user.click(screen.getByRole('button', { name: 'ログインを やめる' }))
  expect(await screen.findByRole('link', { name: 'ステージ' })).toBeInTheDocument()
  expect(await store.getOwner()).toEqual(GUEST_OWNER)
  expect(await store.getMonster()).toMatchObject({ species: 'seiryu' })
})

test('a login in another tab does not show the choice in the child tab; it waits and continues when that tab is done', async () => {
  const store = await guestStore()
  const { auth, remote, mount } = await renderApp({ store })
  remote.seed('creatures', [{ id: 'g1-01', exp: 30, count: 1, first_caught_at: 5 }])
  mount()
  expect(await screen.findByRole('link', { name: 'ステージ' })).toBeInTheDocument()
  auth.signInElsewhere(alice)
  expect(await screen.findByText(/ほかの がめんで おうちの ひとが ログイン して いるよ/)).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'この アカウントには もう きろくが あります' })).not.toBeInTheDocument()
  expect(remote.selects).toEqual([])
  // ほかの タブで むすびつけが おわった
  await store.setOwner(alice)
  expect(await screen.findByRole('link', { name: 'ステージ' }, { timeout: 4000 })).toBeInTheDocument()
})

test('in the waiting tab the parent can continue there after the gate', async () => {
  const store = await guestStore()
  const { auth, remote, user, mount } = await renderApp({ store })
  remote.seed('creatures', [{ id: 'g1-01', exp: 30, count: 1, first_caught_at: 5 }])
  mount()
  expect(await screen.findByRole('link', { name: 'ステージ' })).toBeInTheDocument()
  auth.signInElsewhere(alice)
  await user.click(await screen.findByRole('button', { name: 'ほごしゃの かたへ（この がめんで つづける）' }))
  await answerGate(user)
  expect(await screen.findByRole('heading', { name: 'この アカウントには もう きろくが あります' })).toBeInTheDocument()
})

test('a write refused because another tab changed the owner is reported, not dropped silently', async () => {
  const store = await guestStore()
  const { mount } = await renderApp({ store })
  mount()
  expect(await screen.findByRole('link', { name: 'ステージ' })).toBeInTheDocument()
  await store.setOwner(alice) // ほかの タブで むすびつけた
  await expect(store.recordAnswer('q1', '日', 'read', true, 1)).rejects.toThrow()
  expect(await screen.findByText(/いまの きろくは のこせなかったよ/)).toBeInTheDocument()
})

test('the session ending during linking leaves a consistent state (records linked → "ログインが きれたよ")', async () => {
  const store = await guestStore()
  const { auth, remote, mount } = await renderApp({ store, init: { user: alice } })
  remote.onUpsert = async () => {
    remote.onUpsert = undefined
    auth.expire()
  }
  mount()
  expect(await screen.findByRole('heading', { name: 'ログインが きれたよ' })).toBeInTheDocument()
  expect(await store.getOwner()).toEqual(alice)
  expect(screen.queryByRole('link', { name: 'ステージ' })).not.toBeInTheDocument()
})