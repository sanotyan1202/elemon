import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, test } from 'vitest'
import App from '../../src/App'
import { openStore, type Store } from '../../src/storage/db'
import type { AuthInitResult } from '../../src/sync/auth'
import { createMemoryRemote } from '../../src/sync/memoryRemote'
import { ageBandOf, getAgeBand, getPendingConsent, POLICY_VERSION } from '../../src/ui/ageGate'
import { alice, createFakeAuth } from '../sync/fakeAuth'
import { makeTestContext, settled, withMonster } from './testContext'

beforeEach(() => {
  window.location.hash = '#/'
  localStorage.clear()
})

async function renderApp(opts: { store?: Store; init?: AuthInitResult; online?: boolean } = {}) {
  const store = opts.store ?? (await openStore('test-login-' + Math.random()))
  const auth = createFakeAuth(opts.init ?? { user: null })
  const remote = createMemoryRemote()
  const net = { online: opts.online ?? true }
  const user = userEvent.setup()
  render(<App context={makeTestContext(store, { account: { auth, remote, online: () => net.online } })} />)
  return { store, auth, remote, net, user }
}

const thisYear = new Date().getFullYear()

async function answerAge(user: ReturnType<typeof userEvent.setup>, year: number, month = 1) {
  await user.selectOptions(await screen.findByLabelText('とし'), String(year))
  await user.selectOptions(screen.getByLabelText('つき'), String(month))
  await user.click(screen.getByRole('button', { name: 'つぎへ' }))
}

describe('ageBandOf', () => {
  it('is 13plus only after the 13th birthday month (the birthday month itself counts as under 13)', () => {
    const now = new Date(2026, 11, 17) // 2026-12-17
    expect(ageBandOf(2013, 11, now)).toBe('13plus')
    expect(ageBandOf(2013, 12, now)).toBe('under13')
    expect(ageBandOf(2014, 1, now)).toBe('under13')
    expect(ageBandOf(1980, 5, now)).toBe('13plus')
    expect(ageBandOf(2020, 1, now)).toBe('under13')
  })
})

describe('age screen', () => {
  it('asks the birth year and month neutrally: no preset answer, no hint about an age limit', async () => {
    const { user } = await renderApp()
    expect(await screen.findByText('うまれた とし と つきを おしえてね')).toBeInTheDocument()
    expect(screen.getByLabelText('とし')).toHaveValue('')
    expect(screen.getByLabelText('つき')).toHaveValue('')
    expect(screen.getByRole('button', { name: 'つぎへ' })).toBeDisabled()
    // 何歳なら どうなるかを 出さない
    const words = [...document.querySelectorAll('h1, h2, p, button')].map((e) => e.textContent).join(' ')
    expect(words).not.toMatch(/13|じゅうさん|以上|いじょう|未満|みまん/)
    expect(screen.queryByRole('button', { name: 'Googleで ログイン' })).not.toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('とし'), String(thisYear - 30))
    expect(screen.getByRole('button', { name: 'つぎへ' })).toBeDisabled()
    // 規約は 読める
    expect(screen.getByRole('link', { name: 'プライバシーポリシー' })).toBeInTheDocument()
  })

  it('13 or older: Google and email; only the band is kept on the device', async () => {
    const { user } = await renderApp()
    await answerAge(user, thisYear - 30, 4)
    expect(await screen.findByRole('button', { name: 'Googleで ログイン' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'メールで ログイン' })).toBeInTheDocument()
    expect(getAgeBand()).toBe('13plus')
    expect(JSON.stringify({ ...localStorage })).not.toContain(String(thisYear - 30))
  })

  it('under 13: only the parent email, Google cannot be reached', async () => {
    const { user } = await renderApp()
    await answerAge(user, thisYear - 8, 4)
    expect(await screen.findByRole('button', { name: 'おうちの人の メールで はじめる' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Googleで ログイン' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'メールで ログイン' })).not.toBeInTheDocument()
    expect(getAgeBand()).toBe('under13')
    await user.click(screen.getByRole('button', { name: 'おうちの人の メールで はじめる' }))
    expect(screen.queryByRole('button', { name: /Google/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'コードを おくる' })).toBeDisabled()
  })

  it('is not asked again once answered', async () => {
    localStorage.setItem('elemon-age-band', 'under13')
    await renderApp()
    expect(await screen.findByRole('button', { name: 'おうちの人の メールで はじめる' })).toBeInTheDocument()
    expect(screen.queryByText('うまれた とし と つきを おしえてね')).not.toBeInTheDocument()
  })

  it('a device that is already logged in (no answer yet) keeps playing without the age screen', async () => {
    const store = await withMonster(await openStore('test-login-' + Math.random()))
    await store.setOwner(alice)
    await renderApp({ store, init: { user: alice } })
    await settled()
    expect(await screen.findByRole('link', { name: 'ステージ' })).toBeInTheDocument()
    expect(screen.queryByText('うまれた とし と つきを おしえてね')).not.toBeInTheDocument()
    expect(getAgeBand()).toBeNull()
  })
})

test('13 or older: log in with an email code', async () => {
  localStorage.setItem('elemon-age-band', '13plus')
  const { auth, remote, store, user } = await renderApp()
  await user.click(await screen.findByRole('button', { name: 'メールで ログイン' }))
  await user.type(screen.getByLabelText('メールアドレス'), 'teen@example.com')
  await user.click(screen.getByRole('button', { name: 'コードを おくる' }))
  expect(auth.codesSent).toEqual(['teen@example.com'])
  expect(await screen.findByText(/teen@example.com に 6けたの コードを おくったよ/)).toBeInTheDocument()
  await user.type(screen.getByLabelText('コード'), '000000')
  await user.click(screen.getByRole('button', { name: 'ログイン' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('コードが ちがうか、きげんが きれて いるよ')
  await user.clear(screen.getByLabelText('コード'))
  await user.type(screen.getByLabelText('コード'), '123456')
  await user.click(screen.getByRole('button', { name: 'ログイン' }))
  // はじめての アカウント → なまえ → モンスター選び
  await user.type(await screen.findByLabelText('なまえ（ニックネーム）'), 'けん')
  await user.click(screen.getByRole('button', { name: 'はじめる' }))
  await waitFor(() => expect(window.location.hash).toBe('#/choose'))
  expect((await store.getOwner())?.email).toBe('teen@example.com')
  // 13歳以上の ログインでは 保護者の 同意は 記録しない
  expect(remote.consents).toEqual([])
})

test('email code errors are explained (rate limit, offline)', async () => {
  localStorage.setItem('elemon-age-band', '13plus')
  const { auth, net, user } = await renderApp()
  await user.click(await screen.findByRole('button', { name: 'メールで ログイン' }))
  await user.type(screen.getByLabelText('メールアドレス'), 'teen@example.com')
  auth.failSend = 'rate'
  await user.click(screen.getByRole('button', { name: 'コードを おくる' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('しばらく まってから')
  net.online = false
  await user.click(screen.getByRole('button', { name: 'コードを おくる' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('ネットに つながってから')
  expect(auth.codesSent).toEqual([])
})

test('under 13: the parent reads the explanation, must agree, gets the code, and the consent is recorded on the server', async () => {
  localStorage.setItem('elemon-age-band', 'under13')
  const { auth, remote, user } = await renderApp()
  await user.click(await screen.findByRole('button', { name: 'おうちの人の メールで はじめる' }))
  const info = screen.getByRole('region', { name: '保護者の方へ' })
  for (const t of [/保護者の方のメールアドレス/, /ニックネーム/, /遊びの記録/, /東京/, /消せます/, /同意したものとして/])
    expect(within(info).getAllByText(t).length).toBeGreaterThan(0)
  expect(within(info).getByRole('link', { name: 'プライバシーポリシー' })).toHaveAttribute('href', '#/privacy')

  await user.type(screen.getByLabelText('ほごしゃの メールアドレス'), 'parent@example.com')
  const send = screen.getByRole('button', { name: 'コードを おくる' })
  expect(send).toBeDisabled()
  await user.click(send)
  expect(auth.codesSent).toEqual([])
  await user.click(screen.getByLabelText('ほごしゃです。ないようを 読んで どういします'))
  expect(send).toBeEnabled()
  await user.click(send)
  expect(auth.codesSent).toEqual(['parent@example.com'])
  expect(getPendingConsent()).toEqual({ email: 'parent@example.com', policyVersion: POLICY_VERSION })

  await user.type(await screen.findByLabelText('コード'), '123456')
  await user.click(screen.getByRole('button', { name: 'ログイン' }))
  await user.type(await screen.findByLabelText('なまえ（ニックネーム）'), 'はな')
  await user.click(screen.getByRole('button', { name: 'はじめる' }))
  await waitFor(() => expect(window.location.hash).toBe('#/choose'))
  await waitFor(() => expect(remote.consents).toEqual([{ kind: 'parent', policyVersion: POLICY_VERSION }]))
  expect(getPendingConsent()).toBeNull()
})

test('two or more players: だれが あそぶ？ picks whose records to play', async () => {
  localStorage.setItem('elemon-age-band', '13plus')
  const store = await openStore('test-login-' + Math.random())
  const auth = createFakeAuth({ user: alice })
  const remote = createMemoryRemote()
  remote.seedPlayer(alice.id, 'たろう')
  remote.seedPlayer('p2', 'はな')
  remote.seed('profiles', [{ name: 'はな', name_at: 0, starter: 'byakko', starter_at: 1, companion: 'byakko', companion_at: 1, sound: null, sound_at: null }], 'p2')
  remote.seed('creatures', [{ id: 'byakko', exp: 12, count: 1, first_caught_at: 1 }], 'p2')
  const user = userEvent.setup()
  render(<App context={makeTestContext(store, { account: { auth, remote, online: () => true } })} />)
  expect(await screen.findByRole('heading', { name: 'だれが あそぶ？' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'たろう' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'はな' }))
  expect(await screen.findByRole('link', { name: 'ステージ' })).toBeInTheDocument()
  expect(await store.getOwner()).toEqual({ ...alice, playerId: 'p2' })
  expect((await store.getMonster())?.species).toBe('byakko')
  expect(remote.rows('creatures', alice.id)).toEqual([])
})

test('the player choice can go back to the login screen without wiping anything', async () => {
  localStorage.setItem('elemon-age-band', '13plus')
  const store = await openStore('test-login-' + Math.random())
  const auth = createFakeAuth({ user: alice })
  const remote = createMemoryRemote()
  const user = userEvent.setup()
  render(<App context={makeTestContext(store, { account: { auth, remote, online: () => true } })} />)
  await user.click(await screen.findByRole('button', { name: 'べつの アカウントで ログイン' }))
  expect(await screen.findByRole('button', { name: 'Googleで ログイン' })).toBeInTheDocument()
  expect(auth.calls.signOut).toBe(1)
})

describe('settings: players', () => {
  async function atSettings() {
    window.location.hash = '#/settings'
    localStorage.setItem('elemon-age-band', '13plus')
    const store = await withMonster(await openStore('test-login-' + Math.random()))
    await store.setOwner(alice)
    const r = await renderApp({ store, init: { user: alice } })
    r.remote.seedPlayer(alice.id, 'たろう')
    r.remote.seedPlayer('p2', 'はな')
    r.remote.seed('creatures', [{ id: 'suzaku', exp: 3, count: 1, first_caught_at: 1 }], 'p2')
    r.remote.seed('profiles', [{ name: 'はな', name_at: 0, starter: 'suzaku', starter_at: 1, companion: 'suzaku', companion_at: 1, sound: null, sound_at: null }], 'p2')
    await screen.findByRole('heading', { name: 'せってい' })
    return r
  }

  it('switches to another player after sending everything', async () => {
    const { store, remote, user } = await atSettings()
    await store.recordAnswer('q1', '日', 'read', true, 1)
    await user.click(await screen.findByRole('button', { name: 'はなに きりかえる' }))
    await waitFor(() => expect(window.location.hash).toBe('#/'))
    expect(await store.getOwner()).toEqual({ ...alice, playerId: 'p2' })
    expect((await store.getMonster())?.species).toBe('suzaku')
    expect(remote.rows('question_stats', alice.id)).toHaveLength(1)
    expect((await store.getStats(['q1'])).size).toBe(0)
  })

  it('switching offline keeps everything', async () => {
    const { store, net, user } = await atSettings()
    await screen.findByRole('button', { name: 'はなに きりかえる' })
    net.online = false
    await user.click(screen.getByRole('button', { name: 'はなに きりかえる' }))
    expect(await screen.findByText('ネットに つながってから きりかえてね')).toBeInTheDocument()
    expect((await store.getOwner())?.playerId).toBe(alice.id)
    expect(await store.getMonster()).not.toBeNull()
  })

  it('renames the current player (synced like other records)', async () => {
    const { store, remote, user } = await atSettings()
    await user.click(screen.getByRole('button', { name: 'なまえを かえる' }))
    const input = screen.getByLabelText('なまえ（ニックネーム）')
    await user.clear(input)
    await user.type(input, 'たっくん')
    await user.click(screen.getByRole('button', { name: 'かえる' }))
    expect(await screen.findByText('たっくん')).toBeInTheDocument()
    expect(await store.getPlayerName()).toBe('たっくん')
    const sent = (await store.outboxEntries()).find((e) => e.table === 'profiles')
    expect(sent?.row).toMatchObject({ name: 'たっくん' })
    void remote
  })

  it('adds a player and switches to it', async () => {
    const { store, remote, user } = await atSettings()
    await user.click(screen.getByRole('button', { name: 'プレイヤーを ふやす' }))
    await user.type(screen.getByLabelText('なまえ（ニックネーム）'), 'ゆい')
    await user.click(screen.getByRole('button', { name: 'ふやして きりかえる' }))
    await waitFor(() => expect(window.location.hash).toBe('#/choose'))
    const players = await remote.listPlayers()
    expect(players.map((p) => p.name)).toEqual(['たろう', 'はな', 'ゆい'])
    expect((await store.getOwner())?.playerId).toBe(players[2].id)
  })

  it('deletes another player after a confirmation (never the current one)', async () => {
    const { remote, user } = await atSettings()
    await screen.findByRole('button', { name: 'はなに きりかえる' })
    // いまの 子には「けす」が ない（ほかの 子だけ）
    expect(screen.getAllByRole('button', { name: 'けす' })).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'けす' }))
    expect(screen.getByText('はなの きろくが ぜんぶ きえて、もとに もどせないよ')).toBeInTheDocument()
    await new Promise((r) => setTimeout(r, 450))
    await user.click(screen.getByRole('button', { name: 'はなを けす' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'はなに きりかえる' })).not.toBeInTheDocument())
    expect(remote.deletedPlayers()).toEqual(['p2'])
    expect(remote.rows('creatures', 'p2')).toEqual([])
  })
})

describe('a player deleted on another device', () => {
  it('sends the device back to the player choice with a notice (no ghost rows on the server)', async () => {
    localStorage.setItem('elemon-age-band', '13plus')
    const store = await withMonster(await openStore('test-login-' + Math.random()))
    await store.setOwner({ ...alice, playerId: 'p2' })
    await store.recordAnswer('q1', '日', 'read', true, 1)
    const auth = createFakeAuth({ user: alice })
    const remote = createMemoryRemote()
    remote.seedPlayer(alice.id, 'たろう')
    remote.seedPlayer('p2', 'はな')
    remote.seedPlayer('p3', 'じろう')
    await remote.deletePlayer('p2') // ほかの 端末で 消した
    const user = userEvent.setup()
    render(<App context={makeTestContext(store, { account: { auth, remote, online: () => true } })} />)
    expect(await screen.findByRole('heading', { name: 'だれが あそぶ？' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'はな' })).not.toBeInTheDocument()
    expect(await store.outboxCount()).toBe(0)
    expect(await store.deadLetterCount()).toBe(0)
    expect(remote.rows('question_stats', 'p2')).toEqual([])
    await user.click(screen.getByRole('button', { name: 'たろう' }))
    expect(await screen.findByText('この プレイヤーは ほかの たんまつで けされたよ。あそぶ ひとを えらんでね')).toBeInTheDocument()
    expect((await store.getOwner())?.playerId).toBe(alice.id)
  })
})

describe('learned kanji follow the player', () => {
  const bossRow = { id: 'g1-boss', best_read: 0, best_write: 0, best_practice: 0, boss_best: 10, cleared_at: 5 }
  const starter = { name: 'はな', name_at: 0, starter: 'byakko', starter_at: 1, companion: 'byakko', companion_at: 1, sound: null, sound_at: null }

  it('first login on an empty device: recomputed after the records are read', async () => {
    localStorage.setItem('elemon-age-band', '13plus')
    const store = await openStore('test-login-' + Math.random())
    const auth = createFakeAuth({ user: alice })
    const remote = createMemoryRemote()
    remote.seedPlayer(alice.id, 'はな')
    remote.seed('profiles', [starter], alice.id)
    remote.seed('stage_progress', [bossRow], alice.id)
    render(<App context={makeTestContext(store, { gradeMap: { 記: 1, 録: 1 }, account: { auth, remote, online: () => true } })} />)
    expect(await screen.findByRole('link', { name: '記録' })).toBeInTheDocument()
  })

  it('switching player in settings (after a failed read and a retry) recomputes on the same screen', async () => {
    window.location.hash = '#/settings'
    localStorage.setItem('elemon-age-band', '13plus')
    const store = await withMonster(await openStore('test-login-' + Math.random()))
    await store.setOwner(alice)
    const auth = createFakeAuth({ user: alice })
    const remote = createMemoryRemote()
    remote.seedPlayer(alice.id, 'たろう')
    remote.seedPlayer('p2', 'はな')
    remote.seed('profiles', [starter], 'p2')
    remote.seed('stage_progress', [bossRow], 'p2')
    const user = userEvent.setup()
    render(<App context={makeTestContext(store, { gradeMap: { 設: 1, 定: 1 }, account: { auth, remote, online: () => true } })} />)
    expect(await screen.findByRole('heading', { name: 'せってい' })).toBeInTheDocument()
    const sw = await screen.findByRole('button', { name: 'はなに きりかえる' })
    remote.failSelect = true
    await user.click(sw)
    const failed = await screen.findByText('サーバーと つながらなかったよ。ネットに つながって いるか たしかめてね')
    const retry = within(failed.parentElement!).getByRole('button', { name: 'もういちど' })
    remote.failSelect = false
    await user.click(retry)
    await waitFor(() => expect(screen.getByRole('heading', { name: '設定' })).toBeInTheDocument())
    expect(window.location.hash).toBe('#/settings')
  })
})

test('the parental consent is recorded once even when the login starts twice', async () => {
  localStorage.setItem('elemon-age-band', 'under13')
  const { remote, user } = await renderApp()
  await user.click(await screen.findByRole('button', { name: 'おうちの人の メールで はじめる' }))
  await user.click(screen.getByLabelText('ほごしゃです。ないようを 読んで どういします'))
  await user.type(screen.getByLabelText('ほごしゃの メールアドレス'), 'parent@example.com')
  await user.click(screen.getByRole('button', { name: 'コードを おくる' }))
  await user.type(await screen.findByLabelText('コード'), '123456')
  await user.click(screen.getByRole('button', { name: 'ログイン' }))
  await screen.findByLabelText('なまえ（ニックネーム）')
  await new Promise((r) => setTimeout(r, 50))
  expect(remote.consents).toHaveLength(1)
})