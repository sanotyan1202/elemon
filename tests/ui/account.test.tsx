import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test } from 'vitest'
import App from '../../src/App'
import { createMemoryStore, openStore, type Store } from '../../src/storage/db'
import type { AuthInitResult } from '../../src/sync/auth'
import { createMemoryRemote } from '../../src/sync/memoryRemote'
import { alice, bob, createFakeAuth } from '../sync/fakeAuth'
import { makeTestContext, settled, withMonster } from './testContext'

beforeEach(() => {
  window.location.hash = '#/'
  localStorage.clear()
  // 年齢は 答えずみ（13歳以上）。年齢の 画面の テストは ageGate.test.tsx
  localStorage.setItem('elemon-age-band', '13plus')
})

/** なまえを きめて はじめる（プレイヤーが いない アカウントの 最初） */
async function createFirstPlayer(user: { click(el: Element): Promise<void>; type(el: Element, s: string): Promise<void> }, name = 'たろう') {
  expect(await screen.findByRole('heading', { name: 'なまえを きめよう' })).toBeInTheDocument()
  await user.type(screen.getByLabelText('なまえ（ニックネーム）'), name)
  await user.click(screen.getByRole('button', { name: 'はじめる' }))
}

async function renderApp(opts: { store?: Store; init?: AuthInitResult; online?: boolean } = {}) {
  const store = opts.store ?? (await openStore('test-account-' + Math.random()))
  const auth = createFakeAuth(opts.init ?? { user: null })
  const remote = createMemoryRemote()
  const net = { online: opts.online ?? true }
  const user = userEvent.setup()
  const mount = () => render(<App context={makeTestContext(store, { account: { auth, remote, online: () => net.online } })} />)
  return { store, auth, remote, net, user, mount }
}

const pastGuard = () => new Promise((r) => setTimeout(r, 450))

test('without a login only the login screen is shown', async () => {
  const { auth, user, mount } = await renderApp()
  mount()
  expect(await screen.findByRole('button', { name: 'Googleで ログイン' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'エレメンタリーモンスターズ' })).toBeInTheDocument()
  expect(screen.getByText(/ログインに つかう アカウント（Google か メールアドレス）と、あそびの きろくを サーバーに ほぞんします/)).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'ステージ' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Googleで ログイン' }))
  expect(auth.calls.signIn).toBe(1)
})

test('the login screen has a big install button right under the login buttons', async () => {
  const { mount } = await renderApp()
  mount()
  const google = await screen.findByRole('button', { name: 'Googleで ログイン' })
  const email = screen.getByRole('button', { name: 'メールで ログイン' })
  const install = screen.getByRole('button', { name: 'アプリを インストール' })
  expect(install).toHaveClass('login-install')
  // ならびは ログインの ボタンの すぐ あと
  expect(google.nextElementSibling).toBe(email)
  expect(email.nextElementSibling).toBe(install)
})

test('the install button is hidden on the login screen when opened as the installed app', async () => {
  const saved = window.matchMedia
  window.matchMedia = ((q: string) => ({
    matches: q.includes('standalone'),
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia
  try {
    const { mount } = await renderApp()
    mount()
    expect(await screen.findByRole('button', { name: 'Googleで ログイン' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'アプリを インストール' })).not.toBeInTheDocument()
  } finally {
    window.matchMedia = saved
  }
})

test('other pages also show only the login screen', async () => {
  window.location.hash = '#/settings'
  const { mount } = await renderApp()
  mount()
  expect(await screen.findByRole('button', { name: 'Googleで ログイン' })).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'せってい' })).not.toBeInTheDocument()
})

test('the privacy policy and terms can be read before logging in', async () => {
  const { user, mount } = await renderApp()
  mount()
  await user.click(await screen.findByRole('link', { name: 'プライバシーポリシー' }))
  expect(screen.getByRole('heading', { name: 'プライバシーポリシー' })).toBeInTheDocument()
  expect(screen.getByText(/したがき（案）/)).toBeInTheDocument()
  expect(screen.getAllByRole('link', { name: 'https://github.com/sanotyan1202/elemon/issues' })[0]).toHaveAttribute(
    'href',
    'https://github.com/sanotyan1202/elemon/issues',
  )
  expect(screen.getAllByRole('link', { name: 'sanosgames2026@gmail.com' })[0]).toHaveAttribute('href', 'mailto:sanosgames2026@gmail.com')
  expect(screen.getByText(/日本（東京）にあるサーバー/)).toBeInTheDocument()
  expect(screen.getByText(/表示名と\s*プロフィール写真/)).toBeInTheDocument()
  expect(screen.getByText(/IP アドレス/)).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: '4. 保護者の方の同意（13歳未満のお子さま）' })).toBeInTheDocument()
  expect(screen.getByText(/Gmail/)).toBeInTheDocument()
  expect(screen.getByText(/生年月日そのものは保存せず/)).toBeInTheDocument()
  await user.click(screen.getByRole('link', { name: 'もどる' }))
  await user.click(await screen.findByRole('link', { name: 'りようきやく' }))
  expect(screen.getByRole('heading', { name: '利用規約' })).toBeInTheDocument()
})

test('offline: the login button asks to connect first', async () => {
  const { auth, user, mount } = await renderApp({ online: false })
  mount()
  await user.click(await screen.findByRole('button', { name: 'Googleで ログイン' }))
  expect(screen.getByRole('alert')).toHaveTextContent('ネットに つながってから ログインしてね')
  expect(auth.calls.signIn).toBe(0)
})

test('a failed Google login says so', async () => {
  const { mount } = await renderApp({ init: { user: null, error: 'login-failed' } })
  mount()
  expect(await screen.findByRole('alert')).toHaveTextContent('ログイン できなかったよ')
})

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

test('first login with records on the device: はい moves them to the account', async () => {
  const store = await withMonster(await openStore('test-account-' + Math.random()))
  const { remote, user, mount } = await renderApp({ store, init: { user: alice } })
  remote.seedPlayer(alice.id, 'たろう')
  remote.seed('creatures', [{ id: 'g1-01', exp: 30, count: 1, first_caught_at: 5 }], alice.id)
  mount()
  expect(await screen.findByRole('heading', { name: 'この きろくを このアカウントに うつす？' })).toBeInTheDocument()
  expect(screen.getByText('alice@example.com')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'はい、うつす' }))
  expect(await screen.findByRole('link', { name: 'ステージ' })).toBeInTheDocument()
  // プレイヤーが 1人だけなので えらぶ 画面は とばす
  expect(remote.rows('creatures', alice.id).map((c) => c.id).sort()).toEqual(['g1-01', 'seiryu'])
  expect(await store.getOwner()).toEqual({ ...alice, playerId: alice.id })
})

test('first login with records on the device: いいえ wipes them and starts from the account', async () => {
  const store = await withMonster(await openStore('test-account-' + Math.random()))
  const { remote, user, mount } = await renderApp({ store, init: { user: alice } })
  mount()
  await user.click(await screen.findByRole('button', { name: 'いいえ、この たんまつの きろくは けす' }))
  await createFirstPlayer(user)
  // サーバーにも記録がない新しいアカウントなので、モンスター選びから
  await waitFor(() => expect(window.location.hash).toBe('#/choose'))
  expect(await store.getMonster()).toBeNull()
  expect(remote.rows('creatures')).toHaveLength(0)
})

test('first login on an empty device with a new account: name the first player, then the monster choice', async () => {
  const { store, remote, user, mount } = await renderApp({ init: { user: alice } })
  mount()
  await createFirstPlayer(user, '  たろう  ')
  await waitFor(() => expect(window.location.hash).toBe('#/choose'))
  expect(screen.queryByRole('heading', { name: 'この きろくを このアカウントに うつす？' })).not.toBeInTheDocument()
  const players = await remote.listPlayers()
  expect(players.map((p) => p.name)).toEqual(['たろう'])
  expect(await store.getOwner()).toEqual({ ...alice, playerId: players[0].id })
  expect(await store.getPlayerName()).toBe('たろう')
})

test("another account's sent records are wiped without asking, and none reach the new account", async () => {
  const store = await withMonster(await openStore('test-account-' + Math.random()))
  await store.setOwner(alice)
  await store.removeOutbox((await store.outboxEntries()).map((e) => e.seq)) // A のぶんは送り終わっている
  const { remote, user, mount } = await renderApp({ store, init: { user: bob } })
  mount()
  await createFirstPlayer(user)
  expect(await screen.findByText('まえの ひとの きろくは サーバーに あるので、この たんまつから けしたよ')).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'この きろくを このアカウントに うつす？' })).not.toBeInTheDocument()
  await waitFor(() => expect(window.location.hash).toBe('#/choose'))
  expect(await store.getOwner()).toMatchObject(bob)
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
  expect(screen.queryByRole('button', { name: 'はい、うつす' })).not.toBeInTheDocument()
  expect(remote.upserts).toEqual([])
  expect(remote.selects).toEqual([])
  expect(await store.outboxCount()).toBe(pending)
  expect(await store.getOwner()).toEqual({ ...alice, playerId: alice.id })

  // 前の人でログインしなおす → 端末はそのまま、ログイン画面へ
  await user.click(screen.getByRole('button', { name: 'al***@example.comで ログインしなおす' }))
  expect(await screen.findByRole('button', { name: 'Googleで ログイン' })).toBeInTheDocument()
  expect(auth.calls.signOut).toBe(1)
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
  await createFirstPlayer(user)
  await waitFor(() => expect(window.location.hash).toBe('#/choose'))
  expect(await store.getOwner()).toMatchObject(bob)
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

test('the iPhone home-screen app shows how to log in with Safari', async () => {
  Object.defineProperty(window.navigator, 'standalone', { value: true, configurable: true })
  try {
    const { mount } = await renderApp()
    mount()
    expect(await screen.findByText(/iPhone の ホームがめんから Google で ログインできない ときは、「メールで ログイン」を つかうか、Safari で ひらいて ログインしてね/)).toBeInTheDocument()
  } finally {
    delete (window.navigator as { standalone?: boolean }).standalone
  }
})

test('first login while the server cannot be reached offers to try again', async () => {
  const { net, remote, user, mount } = await renderApp({ init: { user: alice }, online: false })
  mount()
  expect(await screen.findByRole('alert')).toHaveTextContent('サーバーと つながらなかったよ')
  net.online = true
  await user.click(screen.getByRole('button', { name: 'もういちど' }))
  await createFirstPlayer(user)
  await waitFor(() => expect(window.location.hash).toBe('#/choose'))
  expect(remote.selects).toHaveLength(5)
})

test('a store that cannot keep records warns before logging in', async () => {
  const { user, mount } = await renderApp({ store: createMemoryStore() })
  mount()
  expect(await screen.findByRole('alert')).toHaveTextContent('きろくを のこせないよ')
  expect(screen.queryByRole('button', { name: 'Googleで ログイン' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'わかった、つづける' }))
  expect(await screen.findByRole('button', { name: 'Googleで ログイン' })).toBeInTheDocument()
})

test('losing the session elsewhere shows the login screen', async () => {
  const store = await withMonster(await openStore('test-account-' + Math.random()))
  await store.setOwner(alice)
  const { auth, mount } = await renderApp({ store, init: { user: alice } })
  mount()
  expect(await screen.findByRole('link', { name: 'ステージ' })).toBeInTheDocument()
  auth.expire()
  expect(await screen.findByRole('button', { name: 'Googleで ログイン' })).toBeInTheDocument()
})

async function loggedInAtSettings(opts: { online?: boolean } = {}) {
  window.location.hash = '#/settings'
  const store = await withMonster(await openStore('test-account-' + Math.random()))
  await store.setOwner(alice)
  const r = await renderApp({ store, init: { user: alice }, online: opts.online })
  r.mount()
  await screen.findByRole('heading', { name: 'せってい' })
  return r
}

test('settings shows the account instead of erasing local records', async () => {
  await loggedInAtSettings()
  expect(screen.getByText('alice@example.com')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'ログアウト' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'アカウントを けす' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'きろくを ぜんぶ けす' })).not.toBeInTheDocument()
})

test('logout offline stops and keeps the records', async () => {
  const { store, auth, user } = await loggedInAtSettings({ online: false })
  await store.recordAnswer('q1', '日', 'read', true, 1)
  await user.click(screen.getByRole('button', { name: 'ログアウト' }))
  expect(await screen.findByText('ネットに つながってから ログアウトしてね')).toBeInTheDocument()
  expect(await store.getMonster()).not.toBeNull()
  expect(await store.outboxCount()).toBeGreaterThan(0)
  expect(auth.calls.signOut).toBe(0)
})

test('logout online sends everything, wipes the device and shows the login screen', async () => {
  const { store, remote, auth, user } = await loggedInAtSettings()
  await store.recordAnswer('q1', '日', 'read', true, 1)
  await user.click(screen.getByRole('button', { name: 'ログアウト' }))
  expect(await screen.findByRole('button', { name: 'Googleで ログイン' })).toBeInTheDocument()
  expect(remote.rows('question_stats')).toHaveLength(1)
  expect((await store.localPresence()).hasAny).toBe(false)
  expect(auth.calls.signOut).toBe(1)
})

test('logout with only rows the server rejects offers to throw them away', async () => {
  const { store, remote, auth, user } = await loggedInAtSettings()
  remote.reject('question_stats', 'bad')
  await store.recordAnswer('bad', '日', 'read', true, 1)
  await user.click(screen.getByRole('button', { name: 'ログアウト' }))
  const discard = await screen.findByRole('button', { name: 'おくれない きろくを すてて ログアウト' })
  expect(auth.calls.signOut).toBe(0)
  await user.click(discard)
  expect(await screen.findByRole('button', { name: 'Googleで ログイン' })).toBeInTheDocument()
  expect(auth.calls.signOut).toBe(1)
})

test('deleting the account asks twice, then deletes, wipes and logs out', async () => {
  const { store, auth, user } = await loggedInAtSettings()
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
  expect(await screen.findByRole('button', { name: 'Googleで ログイン' })).toBeInTheDocument()
  expect(auth.calls.deleteAccount).toBe(1)
  expect(await store.getMonster()).toBeNull()
  expect(auth.calls.signOut).toBe(1)
})

test('when the server cannot delete the account, nothing on the device is lost', async () => {
  const { store, auth, user } = await loggedInAtSettings()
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
  const store = await withMonster(await openStore('test-account-' + Math.random()))
  await store.setOwner(alice)
  const { mount } = await renderApp({ store, init: { user: alice } })
  mount()
  expect(await screen.findByRole('heading', { name: 'きろくと プライバシー' })).toBeInTheDocument()
  expect(screen.getByText(/アカウントを けす/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'プライバシーポリシー' })).toHaveAttribute('href', '#/privacy')
  expect(screen.getByRole('link', { name: 'りようきやく' })).toHaveAttribute('href', '#/terms')
})
