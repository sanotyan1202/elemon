import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode } from 'react'
import { expect, test } from 'vitest'
import App from '../../src/App'
import type { Se, SoundEngine } from '../../src/audio/sound'
import { parseArtManifest, type ArtManifest } from '../../src/core/art'
import { seededRng } from '../../src/core/random'
import { openStore, type Store } from '../../src/storage/db'
import { grade1Fixture } from '../fixtures'
import { artFixture, clearPractice, clearStages, makeTestContext, settled, withMonster } from './testContext'

const gradeMap = Object.fromEntries(grade1Fixture.kanji.map((k) => [k.char, 1 as const]))

/** 捕まえる演出が終わるまで（ゆれる → 結果）待つ */
const SCENE_WAIT = { timeout: 6000 }

const newStore = async (): Promise<Store> => clearPractice(await withMonster(await openStore('test-catch-' + Math.random())))

/** 問題を作るまでは seededRng、force を入れたらその値を返す（捕まえる抽選を決める） */
function controlledRng() {
  const base = seededRng(5)
  const c = { force: null as number | null, calls: 0 }
  const rng = () => {
    if (c.force === null) return base()
    c.calls++
    return c.force
  }
  return { rng, c }
}

async function open(store: Store, hash: string, opts: { strict?: boolean; art?: ArtManifest } = {}) {
  window.location.hash = hash
  const played: Se[] = []
  const sound: SoundEngine = { unlock() {}, playBgm() {}, playSe: (s) => played.push(s), apply() {}, setPaused() {} }
  const { rng, c } = controlledRng()
  const app = <App context={makeTestContext(store, { gradeMap, rng, sound, ...(opts.art ? { art: opts.art } : {}) })} />
  render(opts.strict ? <StrictMode>{app}</StrictMode> : app)
  await settled()
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'これで いく！' }))
  await screen.findByText(/もんめ/)
  return { user, played, roll: c }
}

const targetChar = () => document.querySelector('.sentence-target')!.textContent!

async function answerRead(user: ReturnType<typeof userEvent.setup>, correct: boolean) {
  const reading = grade1Fixture.examples.find((e) => e.char === targetChar())!.targetReading
  const btn = correct
    ? screen.getByRole('button', { name: reading })
    : screen.getAllByRole('button').find((b) => b.className.includes('choice') && b.textContent !== reading)!
  await user.click(btn)
  await user.click(await screen.findByRole('button', { name: 'つぎへ' }))
}

const summary = () => document.querySelector('.catch-summary')?.textContent

test('the chosen companion fights and gets the exp: correct answers × grade rate plus the clear bonus', { timeout: 15000 }, async () => {
  const store = await newStore()
  await store.catchCreature('g1-01', 0, 1)
  await store.setCompanion('g1-01')
  await store.recordStageTest('g1-01', 'write', 100, 1)
  const { user, roll } = await open(store, '#/stages/g1-01/read')
  roll.force = 0.99
  for (let i = 0; i < 5; i++) await answerRead(user, true)
  expect(await screen.findByText('ステージクリア！')).toBeInTheDocument()
  // 1年: 5問 × 5 ＋ 初クリア 50
  expect(screen.getByText('＋75 けいけんち')).toBeInTheDocument()
  expect((await store.getCreature('g1-01'))?.exp).toBe(75)
  // 最初の1匹には入らない
  expect((await store.getCreature('seiryu'))?.exp).toBe(0)
  // 結果画面の子も連れていった子
  expect(document.querySelector('.ending__player img')).toHaveAttribute('alt', 'enemy1')
})

test('exp is given even when the enemy flees', async () => {
  const store = await newStore()
  const { user } = await open(store, '#/stages/g1-01/read')
  for (let i = 0; i < 4; i++) await answerRead(user, true)
  await answerRead(user, false)
  expect(await screen.findByText('にげられた…')).toBeInTheDocument()
  expect(await screen.findByText('＋20 けいけんち')).toBeInTheDocument()
  expect((await store.getCreature('seiryu'))?.exp).toBe(20)
  expect(screen.queryByText('ステージクリア！')).not.toBeInTheDocument()
})

test('the stage catch chance is 60%', { timeout: 15000 }, async () => {
  const store = await newStore()
  const { user, roll } = await open(store, '#/stages/g1-01/read')
  roll.force = 0.59
  for (let i = 0; i < 5; i++) await answerRead(user, true)
  await waitFor(() => expect(summary()).toBe('enemy1が なかまに なった！'), SCENE_WAIT)
  expect(await store.getCreature('g1-01')).toMatchObject({ count: 1 })
})

/** 結果の上の場面が おちつくまで まつ（なかまに ならなかったら 場面は出ない） */
async function noFriend(played: Se[]) {
  expect(await screen.findByText('クリア！')).toBeInTheDocument()
  await new Promise((r) => setTimeout(r, 2200))
  expect(summary()).toBeUndefined()
  expect(document.querySelector('.friend')).toBeNull()
  expect(screen.queryByText(/なかまに なりたそうに|さっていった|にげられた/)).not.toBeInTheDocument()
  expect(played).not.toContain('heart')
}

test('at 0.6 or more the enemy does not join: just クリア！ with no sad message', { timeout: 15000 }, async () => {
  const store = await newStore()
  const { user, played, roll } = await open(store, '#/stages/g1-01/read')
  roll.force = 0.6
  for (let i = 0; i < 5; i++) await answerRead(user, true)
  await noFriend(played)
})

test('the defeated enemy becomes a friend in the top scene and is registered in the picture book', { timeout: 15000 }, async () => {
  const store = await newStore()
  const { user, played, roll } = await open(store, '#/stages/g1-01/read')
  roll.force = 0
  for (let i = 0; i < 5; i++) await answerRead(user, true)
  expect(await screen.findByText('たおした！')).toBeInTheDocument()
  expect(await screen.findByText('enemy1が なかまに なりたそうに こちらを みている…', undefined, SCENE_WAIT)).toBeInTheDocument()
  // 場面は 結果画面の上の .ending の中
  expect(document.querySelector('.ending .friend')).not.toBeNull()
  await waitFor(() => expect(summary()).toBe('enemy1が なかまに なった！'), SCENE_WAIT)
  expect(document.querySelector('.ending .friend__text')?.textContent).toBe('enemy1が なかまに なった！')
  expect(screen.getByText('ずかんに とうろく！')).toBeInTheDocument()
  expect(played).toContain('heart')
  expect(played).toContain('friend')
  expect(document.querySelector('.catch-ball')).toBeNull()
  expect(await store.getCreature('g1-01')).toMatchObject({ count: 1, exp: 0 })
  expect(roll.calls).toBe(1)
  // ボタンは演出のあとも出ている
  expect(screen.getByRole('button', { name: 'もういちど' })).toBeInTheDocument()
})

test('nothing is registered when the roll fails', { timeout: 15000 }, async () => {
  const store = await newStore()
  const { user, played, roll } = await open(store, '#/stages/g1-01/read')
  roll.force = 0.99
  for (let i = 0; i < 5; i++) await answerRead(user, true)
  await noFriend(played)
  expect(await store.getCreature('g1-01')).toBeNull()
})

test('a second catch increases the count and gives the duplicate bonus', { timeout: 15000 }, async () => {
  const store = await newStore()
  await store.catchCreature('g1-01', 0, 1)
  const { user, roll } = await open(store, '#/stages/g1-01/read')
  roll.force = 0
  for (let i = 0; i < 5; i++) await answerRead(user, true)
  await waitFor(() => expect(summary()).toBe('enemy1が また なかまに なった！（2ひきめ）'), SCENE_WAIT)
  expect(screen.getByText('ボーナス ＋50 けいけんち')).toBeInTheDocument()
  expect(screen.queryByText('ずかんに とうろく！')).not.toBeInTheDocument()
  expect(await store.getCreature('g1-01')).toMatchObject({ count: 2, exp: 50 })
  // 連れていった子の分は別
  expect((await store.getCreature('seiryu'))?.exp).toBe(25)
})

test('catching the same creature as the companion adds the duplicate bonus to the growth', { timeout: 15000 }, async () => {
  const store = await newStore()
  await store.catchCreature('g1-01', 0, 1)
  await store.setCompanion('g1-01')
  await store.recordStageTest('g1-01', 'write', 100, 1)
  const { user, roll } = await open(store, '#/stages/g1-01/read')
  roll.force = 0
  for (let i = 0; i < 5; i++) await answerRead(user, true)
  // 5問 × 5 ＋ 初クリア 50 ＋ 同じ子のボーナス 50
  expect(await screen.findByText('＋125 けいけんち')).toBeInTheDocument()
  expect(screen.getByText('レベルアップ！ Lv.1 → Lv.2')).toBeInTheDocument()
  expect((await store.getCreature('g1-01'))?.exp).toBe(125)
})

test('a fallback enemy (no creature for the grade) is never rolled or caught', { timeout: 15000 }, async () => {
  const store = await newStore()
  const art = parseArtManifest({
    creatures: artFixture.creatures.filter((c) => c.kind === 'starter'),
    fallbackEnemy: { file: 'fallback-enemy.svg', name: 'fallback' },
  })
  const { user, roll } = await open(store, '#/stages/g1-01/read', { art })
  roll.force = 0
  for (let i = 0; i < 5; i++) await answerRead(user, true)
  expect(await screen.findByText('たおした！')).toBeInTheDocument()
  await screen.findByText('＋25 けいけんち')
  await new Promise((r) => setTimeout(r, 100))
  expect(roll.calls).toBe(0)
  expect(summary()).toBeUndefined()
  expect(screen.queryByText(/なかまに なりたそうに/)).not.toBeInTheDocument()
  expect(await store.getCreature('g1-01')).toBeNull()
  expect((await store.getCreature('seiryu'))?.count).toBe(1)
})

test('no catch roll when the enemy flees', async () => {
  const store = await newStore()
  const { user, played, roll } = await open(store, '#/stages/g1-01/read')
  roll.force = 0
  for (let i = 0; i < 5; i++) await answerRead(user, i !== 2)
  expect(await screen.findByText('にげられた…')).toBeInTheDocument()
  await screen.findByText('＋20 けいけんち')
  await new Promise((r) => setTimeout(r, 100))
  expect(roll.calls).toBe(0)
  expect(await store.getCreature('g1-01')).toBeNull()
  expect(screen.queryByText(/なかまに なりたそうに/)).not.toBeInTheDocument()
  expect(summary()).toBeUndefined()
  expect(played).not.toContain('heart')
})

/** まちがえる（つぎへ は おさない） */
async function clickWrong(user: ReturnType<typeof userEvent.setup>) {
  const reading = grade1Fixture.examples.find((e) => e.char === targetChar())!.targetReading
  await user.click(screen.getAllByRole('button').find((b) => b.className.includes('choice') && b.textContent !== reading)!)
}

test('a KO ends the test early: やられた…, exp for the correct answers, only answered records, no clear and no catch', { timeout: 15000 }, async () => {
  const store = await clearStages(await newStore(), 'g1-01')
  // 2つめの ステージは 敵 Lv.8。Lv.1 なら 3回 まちがえると やられる
  const { user, roll, played } = await open(store, '#/stages/g1-02/read')
  roll.force = 0
  await answerRead(user, true)
  await answerRead(user, false)
  await answerRead(user, false)
  expect(screen.getByText('4 / 5 もんめ')).toBeInTheDocument()
  await clickWrong(user)
  // まず 戦いの場面で やられる（HP 0）。そのあと 結果画面
  expect(screen.getByRole('status')).toHaveTextContent('やられた…')
  expect(screen.getByRole('meter', { name: 'じぶんの たいりょく' })).toHaveAttribute('aria-valuenow', '0')
  expect(screen.queryByRole('button', { name: 'つぎへ' })).not.toBeInTheDocument()
  await screen.findByRole('heading', { name: 'けっか' }, { timeout: 3000 })
  expect(screen.getByText('やられた…')).toBeInTheDocument()
  expect(document.querySelector('.ending')).toHaveClass('ending--ko')
  // 1問 正解 × 5
  expect(await screen.findByText('＋5 けいけんち')).toBeInTheDocument()
  expect((await store.getCreature('seiryu'))?.exp).toBe(5)
  expect(screen.getByText('20てん / 100てん')).toBeInTheDocument()
  expect(document.querySelectorAll('.result-list li')).toHaveLength(4)
  expect(screen.queryByText(/ステージクリア！|たおした！|にげられた…/)).not.toBeInTheDocument()
  // 記録は 答えた 4問ぶん
  await waitFor(async () => expect((await store.listTestRecords()).length).toBe(1))
  const [rec] = await store.listTestRecords()
  expect(rec.items).toHaveLength(4)
  expect(rec).toMatchObject({ score: 20, max: 100, stageId: 'g1-02' })
  expect((await store.allStats()).length).toBe(4)
  const progress = (await store.getStageProgress(['g1-02'])).get('g1-02')
  expect(progress?.clearedAt ?? null).toBeNull()
  await new Promise((r) => setTimeout(r, 200))
  expect(roll.calls).toBe(0)
  expect(await store.getCreature('g1-01')).toBeNull()
  expect(played).not.toContain('defeat')
})

test('a KO on the last question is still a KO (not a flee)', { timeout: 15000 }, async () => {
  const store = await newStore()
  // 1つめの ステージ（Lv.1）: 5回 耐えられるので、5問 ぜんぶ まちがえると 最後で やられる
  const { user } = await open(store, '#/stages/g1-01/read')
  for (let i = 0; i < 4; i++) await answerRead(user, false)
  await clickWrong(user)
  await screen.findByRole('heading', { name: 'けっか' }, { timeout: 3000 })
  expect(screen.getByText('やられた…')).toBeInTheDocument()
  expect(screen.queryByText('にげられた…')).not.toBeInTheDocument()
})

test('exp and catch happen once per result',{ timeout: 15000 }, async () => {
  const real = await newStore()
  const calls = { addExp: 0, catchCreature: 0 }
  const store: Store = {
    ...real,
    addExp: (...args) => {
      calls.addExp++
      return real.addExp(...args)
    },
    catchCreature: (...args) => {
      calls.catchCreature++
      return real.catchCreature(...args)
    },
  }
  const { user, roll } = await open(store, '#/stages/g1-01/read', { strict: true })
  roll.force = 0
  for (let i = 0; i < 5; i++) await answerRead(user, true)
  await waitFor(() => expect(summary()).toBe('enemy1が なかまに なった！'), SCENE_WAIT)
  await new Promise((r) => setTimeout(r, 100))
  expect(calls).toEqual({ addExp: 1, catchCreature: 1 })
  expect(roll.calls).toBe(1)
  expect((await real.getCreature('seiryu'))?.exp).toBe(25)
  expect(await real.getCreature('g1-01')).toMatchObject({ count: 1 })
})

test('the result still works when giving exp fails', async () => {
  const real = await newStore()
  const store: Store = { ...real, addExp: () => Promise.reject(new Error('boom')) }
  const origWarn = console.warn
  console.warn = () => {}
  try {
    const { user } = await open(store, '#/stages/g1-01/read')
    for (let i = 0; i < 5; i++) await answerRead(user, i !== 0)
    expect(await screen.findByText('にげられた…')).toBeInTheDocument()
    expect(screen.getByText('80てん / 100てん')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'もういちど' })).toBeInTheDocument()
    await waitFor(() => expect(document.querySelector('.ending__player img')).not.toBeNull())
  } finally {
    console.warn = origWarn
  }
})
