import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test } from 'vitest'
import App from '../../src/App'
import { createMemoryStore, openStore, type Store } from '../../src/storage/db'
import type { AuthInitResult } from '../../src/sync/auth'
import { createMemoryRemote } from '../../src/sync/memoryRemote'
import { alice, createFakeAuth } from '../sync/fakeAuth'
import { makeTestContext, settled, withMonster } from './testContext'

beforeEach(() => {
  window.location.hash = '#/'
})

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
  expect(screen.getByRole('heading', { name: 'エレモン' })).toBeInTheDocument()
  expect(screen.getByText(/ほごしゃの かたへ：Google アカウントで ログインします。あそびの きろくを サーバーに ほぞんします/)).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'ステージ' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Googleで ログイン' }))
  expect(auth.calls.signIn).toBe(1)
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
  await user.click(screen.getByRole('link', { name: 'もどる' }))
  await user.click(await screen.findByRole('link', { name: 'りようきやく' }))
  expect(screen.getByRole('heading', { name: 'りようきやく' })).toBeInTheDocument()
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
  await store.setOwner(alice.id)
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
  remote.seed('creatures', [{ id: 'g1-01', exp: 30, count: 1, first_caught_at: 5 }])
  mount()
  expect(await screen.findByRole('heading', { name: 'この きろくを このアカウントに うつす？' })).toBeInTheDocument()
  expect(screen.getByText('alice@example.com')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'はい、うつす' }))
  expect(await screen.findByRole('link', { name: 'ステージ' })).toBeInTheDocument()
  expect(remote.rows('creatures').map((c) => c.id).sort()).toEqual(['g1-01', 'seiryu'])
  expect(await store.getOwner()).toBe(alice.id)
})

test('first login with records on the device: いいえ wipes them and starts from the account', async () => {
  const store = await withMonster(await openStore('test-account-' + Math.random()))
  const { remote, user, mount } = await renderApp({ store, init: { user: alice } })
  mount()
  await user.click(await screen.findByRole('button', { name: 'いいえ、この たんまつの きろくは けす' }))
  // サーバーにも記録がない新しいアカウントなので、モンスター選びから
  await waitFor(() => expect(window.location.hash).toBe('#/choose'))
  expect(await store.getMonster()).toBeNull()
  expect(remote.rows('creatures')).toHaveLength(0)
})

test('first login on an empty device with a new account starts with the monster choice', async () => {
  const { store, mount } = await renderApp({ init: { user: alice } })
  mount()
  await waitFor(() => expect(window.location.hash).toBe('#/choose'))
  expect(screen.queryByRole('heading', { name: 'この きろくを このアカウントに うつす？' })).not.toBeInTheDocument()
  expect(await store.getOwner()).toBe(alice.id)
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
  await store.setOwner(alice.id)
  const { auth, mount } = await renderApp({ store, init: { user: alice } })
  mount()
  expect(await screen.findByRole('link', { name: 'ステージ' })).toBeInTheDocument()
  auth.expire()
  expect(await screen.findByRole('button', { name: 'Googleで ログイン' })).toBeInTheDocument()
})

async function loggedInAtSettings(opts: { online?: boolean } = {}) {
  window.location.hash = '#/settings'
  const store = await withMonster(await openStore('test-account-' + Math.random()))
  await store.setOwner(alice.id)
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
  await store.setOwner(alice.id)
  const { mount } = await renderApp({ store, init: { user: alice } })
  mount()
  expect(await screen.findByRole('heading', { name: 'きろくと プライバシー' })).toBeInTheDocument()
  expect(screen.getByText(/アカウントを けす/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'プライバシーポリシー' })).toHaveAttribute('href', '#/privacy')
  expect(screen.getByRole('link', { name: 'りようきやく' })).toHaveAttribute('href', '#/terms')
})
