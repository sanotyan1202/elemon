import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test } from 'vitest'
import App from '../../src/App'
import type { SoundEngine } from '../../src/audio/sound'
import { DEFAULT_SOUND, openStore, type SoundSettings } from '../../src/storage/db'
import { answerGate, openParentArea } from './gateHelper'
import { makeTestContext, settled, withMonster } from './testContext'

beforeEach(() => {
  window.location.hash = '#/settings'
})

async function setup() {
  const store = await withMonster(await openStore('test-settings-' + Math.random()))
  const applied: SoundSettings[] = []
  const sound: SoundEngine = {
    unlock: () => {},
    playBgm: () => {},
    playSe: () => {},
    apply: (s) => applied.push(s),
    setPaused: () => {},
  }
  render(<App context={makeTestContext(store, { sound })} />)
  await settled()
  await screen.findByRole('heading', { name: 'せってい' })
  await waitFor(() => expect(screen.getByRole('checkbox', { name: 'おんがく' })).toBeEnabled())
  return { store, applied, user: userEvent.setup() }
}

test('toggles BGM and SE separately and saves them', async () => {
  const { store, applied, user } = await setup()
  const bgm = screen.getByRole('checkbox', { name: 'おんがく' })
  const se = screen.getByRole('checkbox', { name: 'こうかおん' })
  expect(bgm).toBeChecked()
  await user.click(bgm)
  await waitFor(async () => expect((await store.getSound()).bgmOn).toBe(false), { timeout: 4000 })
  expect((await store.getSound()).seOn).toBe(true)
  expect(applied.at(-1)).toMatchObject({ bgmOn: false, seOn: true })
  await user.click(se)
  await waitFor(async () => expect((await store.getSound()).seOn).toBe(false), { timeout: 4000 })
  expect(applied.at(-1)).toMatchObject({ bgmOn: false, seOn: false })

  fireEvent.change(screen.getByRole('slider', { name: 'おんがくの おおきさ' }), { target: { value: '0.3' } })
  fireEvent.change(screen.getByRole('slider', { name: 'こうかおんの おおきさ' }), { target: { value: '0.6' } })
  await waitFor(async () => expect(await store.getSound()).toMatchObject({ bgmVolume: 0.3, seVolume: 0.6 }), { timeout: 4000 })
  expect(applied.at(-1)).toMatchObject({ bgmOn: false, seOn: false, bgmVolume: 0.3, seVolume: 0.6 })
})

// かくにんボタンは でた直後 400ms は むしされる
const pastGuard = () => new Promise((r) => setTimeout(r, 450))

test('asks twice before erasing all records', async () => {
  const { store, user } = await setup()
  await openParentArea(user)
  await user.click(screen.getByRole('button', { name: 'きろくを ぜんぶ けす' }))
  expect(screen.getByText('ほんとうに けす？ モンスターも きえるよ')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'やめる' }))
  expect(screen.queryByText('ほんとうに けす？ モンスターも きえるよ')).not.toBeInTheDocument()
  expect(await store.getMonster()).not.toBeNull()

  await user.click(screen.getByRole('button', { name: 'きろくを ぜんぶ けす' }))
  await pastGuard()
  await user.click(screen.getByRole('button', { name: 'けす' }))
  expect(screen.getByText('さいごの かくにん')).toBeInTheDocument()
  expect(await store.getMonster()).not.toBeNull()
  await user.click(screen.getByRole('button', { name: 'やめる' }))
  expect(await store.getMonster()).not.toBeNull()

  await user.click(screen.getByRole('button', { name: 'きろくを ぜんぶ けす' }))
  await pastGuard()
  await user.click(screen.getByRole('button', { name: 'けす' }))
  await pastGuard()
  await user.click(screen.getByRole('button', { name: 'ぜんぶ けす' }))
  await waitFor(async () => expect(await store.getMonster()).toBeNull(), { timeout: 4000 })
})

test('a quick double tap on けす does not erase the monster', async () => {
  const { store, user } = await setup()
  await openParentArea(user)
  await user.click(screen.getByRole('button', { name: 'きろくを ぜんぶ けす' }))
  await pastGuard()
  await user.click(screen.getByRole('button', { name: 'けす' }))
  expect(screen.getByText('さいごの かくにん')).toBeInTheDocument()
  // すぐ もういちど おしても さいごの かくにんは とおらない
  await user.click(screen.getByRole('button', { name: 'ぜんぶ けす' }))
  await settled()
  expect(await store.getMonster()).not.toBeNull()
  expect(screen.getByText('さいごの かくにん')).toBeInTheDocument()
  // さいごの かくにんでは やめるが ぜんぶ けすの あと
  const buttons = screen.getAllByRole('button').map((b) => b.textContent)
  expect(buttons.indexOf('ぜんぶ けす')).toBeLessThan(buttons.indexOf('やめる'))
})

test('resetting also resets the running sound engine to the defaults', async () => {
  const { applied, user } = await setup()
  await user.click(screen.getByRole('checkbox', { name: 'おんがく' }))
  expect(applied.at(-1)).toMatchObject({ bgmOn: false })
  await openParentArea(user)
  await user.click(screen.getByRole('button', { name: 'きろくを ぜんぶ けす' }))
  await pastGuard()
  await user.click(screen.getByRole('button', { name: 'けす' }))
  await pastGuard()
  await user.click(screen.getByRole('button', { name: 'ぜんぶ けす' }))
  await waitFor(() => expect(applied.at(-1)).toEqual(DEFAULT_SOUND), { timeout: 4000 })
})

test('goes to the monster choice after erasing', async () => {
  const { user } = await setup()
  await openParentArea(user)
  await user.click(screen.getByRole('button', { name: 'きろくを ぜんぶ けす' }))
  await pastGuard()
  await user.click(screen.getByRole('button', { name: 'けす' }))
  await pastGuard()
  await user.click(screen.getByRole('button', { name: 'ぜんぶ けす' }))
  await waitFor(() => expect(window.location.hash).toBe('#/choose'))
  await settled()
  expect(window.location.hash).toBe('#/choose')
})

test('the parent area (erase, data status) is behind the parent gate; a wrong answer closes it', async () => {
  const { user } = await setup()
  expect(screen.queryByRole('button', { name: 'きろくを ぜんぶ けす' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'ほごしゃの かたへ（データの ほぞん・ひきつぎ）' }))
  expect(screen.getByRole('dialog', { name: 'ほごしゃの かくにん' })).toBeInTheDocument()
  await answerGate(user, false)
  expect(screen.queryByRole('dialog', { name: 'ほごしゃの かくにん' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'きろくを ぜんぶ けす' })).not.toBeInTheDocument()

  await openParentArea(user)
  // ログインの しくみが ない（Play 用ビルドと 同じ）ので ログインの ボタンは ない
  expect(screen.getByText(/この たんまつだけに ほぞん されています/)).toBeInTheDocument()
  expect(screen.queryByText(/ログインすると サーバーに のこせます/)).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Googleで ログイン' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'きろくを ぜんぶ けす' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'とじる' }))
  expect(screen.queryByRole('button', { name: 'きろくを ぜんぶ けす' })).not.toBeInTheDocument()
})