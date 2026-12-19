import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode } from 'react'
import { expect, test } from 'vitest'
import App from '../../src/App'
import type { Se, SoundEngine } from '../../src/audio/sound'
import { parseArtManifest, type ArtManifest } from '../../src/core/art'
import { expOfLevel } from '../../src/core/growth'
import { seededRng } from '../../src/core/random'
import { openStore, type Store } from '../../src/storage/db'
import { grade1Fixture } from '../fixtures'
import { artFixture, clearStages, makeTestContext, settled, withMonster, NO_STROKES } from './testContext'

const gradeMap = Object.fromEntries(grade1Fixture.kanji.map((k) => [k.char, 1 as const]))

/** 捕まえる演出が終わるまで（ゆれる → 結果）待つ */
const SCENE_WAIT = { timeout: 9000 }

const newStore = async (): Promise<Store> => withMonster(await openStore('test-catch-' + Math.random()))

/** いまの テストの rng の 呼ばれた数（もう一度 出た よみの問題は 選択肢を まぜなおすので、答える前に 0 に もどす） */
let currentRoll: { calls: number } | null = null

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
  currentRoll = c
  const app = <App context={makeTestContext(store, { ...NO_STROKES, gradeMap, rng, sound, ...(opts.art ? { art: opts.art } : {}) })} />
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

/**
 * misses 回 まちがえてから、結果画面まで せいかいする（Lv.1 どうしは 10 回 せいかいで たおす）。
 * 答えた数を かえす
 */
async function defeat(user: ReturnType<typeof userEvent.setup>, misses = 0): Promise<number> {
  let n = 0
  for (let i = 0; i < misses; i++, n++) await answerRead(user, false)
  while (!screen.queryByRole('heading', { name: 'けっか' }) && n < 40) {
    // 抽選の 回数だけ 数えるよう、答える前に 0 に（選択肢の まぜなおしは 問題が 出たときに 終わっている）
    if (currentRoll) currentRoll.calls = 0
    await answerRead(user, true)
    n++
  }
  return n
}

test('the chosen companion fights and gets the exp: correct answers × grade rate plus the clear bonus', { timeout: 25000 }, async () => {
  const store = await newStore()
  await store.catchCreature('g1-01', 0, 1)
  await store.setCompanion('g1-01')
  await store.recordStageTest('g1-01', 'write', 100, 1)
  const { user, roll } = await open(store, '#/stages/g1-01/battle')
  // 1 ミス → 70%。0.99 なら なかまに ならない
  roll.force = 0.99
  expect(await defeat(user, 1)).toBe(11)
  expect(await screen.findByText('ステージクリア！')).toBeInTheDocument()
  // 1年: 10問 × 5 ＋ 初クリア 50
  expect(screen.getByText('＋100 けいけんち')).toBeInTheDocument()
  expect((await store.getCreature('g1-01'))?.exp).toBe(100)
  // 最初の1匹には入らない
  expect((await store.getCreature('seiryu'))?.exp).toBe(0)
  // 結果画面の子も連れていった子
  expect(document.querySelector('.ending__player img')).toHaveAttribute('alt', 'enemy1')
})

test('with no miss the defeated enemy always joins (100%)', { timeout: 25000 }, async () => {
  const store = await newStore()
  const { user, roll } = await open(store, '#/stages/g1-01/battle')
  roll.force = 0.99
  await defeat(user)
  await waitFor(() => expect(summary()).toBe('enemy1が なかまに なった！'), SCENE_WAIT)
  expect(await store.getCreature('g1-01')).toMatchObject({ count: 1 })
})

test('a caught enemy joins at the level it had as the enemy', { timeout: 25000 }, async () => {
  const store = await clearStages(await newStore(), 'g1-01')
  await store.addExp('seiryu', expOfLevel(8))
  // 2つめの ステージは 敵 Lv.8
  const { user, roll } = await open(store, '#/stages/g1-02/battle')
  roll.force = 0.99
  await defeat(user)
  await waitFor(() => expect(summary()).toMatch(/が なかまに なった！$/), SCENE_WAIT)
  const caught = (await store.allCreatures()).filter((c) => c.id !== 'seiryu')
  expect(caught).toHaveLength(1)
  expect(caught[0]).toMatchObject({ count: 1, exp: expOfLevel(8) })
})

test('the catch chance goes down 20% per miss (2 misses: 60%)', { timeout: 25000 }, async () => {
  const store = await newStore()
  const { user, roll } = await open(store, '#/stages/g1-01/battle')
  roll.force = 0.59
  await defeat(user, 2)
  await waitFor(() => expect(summary()).toBe('enemy1が なかまに なった！'), SCENE_WAIT)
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

test('with one miss, at 0.8 or more the enemy does not join: just クリア！ with no sad message', { timeout: 25000 }, async () => {
  const store = await newStore()
  const { user, played, roll } = await open(store, '#/stages/g1-01/battle')
  roll.force = 0.8
  await defeat(user, 1)
  await noFriend(played)
})

test('the defeated enemy becomes a friend in the top scene and is registered in the picture book', { timeout: 25000 }, async () => {
  const store = await newStore()
  const { user, played, roll } = await open(store, '#/stages/g1-01/battle')
  roll.force = 0
  await defeat(user)
  expect(await screen.findByText('たおした！')).toBeInTheDocument()
  // 場面は 結果画面の上の .ending の中。ハートの あいだは 文を 出さない
  await waitFor(() => expect(document.querySelector('.ending .friend--intro')).not.toBeNull(), SCENE_WAIT)
  expect(document.querySelector('.ending .friend__text')).toBeNull()
  expect(screen.queryByText(/なりたそうに/)).not.toBeInTheDocument()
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

test('nothing is registered when the roll fails', { timeout: 25000 }, async () => {
  const store = await newStore()
  const { user, played, roll } = await open(store, '#/stages/g1-01/battle')
  roll.force = 0.99
  await defeat(user, 3)
  await noFriend(played)
  expect(await store.getCreature('g1-01')).toBeNull()
})

test('a second catch increases the count and gives the duplicate bonus', { timeout: 25000 }, async () => {
  const store = await newStore()
  await store.catchCreature('g1-01', 0, 1)
  const { user, roll } = await open(store, '#/stages/g1-01/battle')
  roll.force = 0
  await defeat(user)
  await waitFor(() => expect(summary()).toBe('enemy1が また なかまに なった！（2ひきめ）'), SCENE_WAIT)
  expect(screen.getByText('ボーナス ＋50 けいけんち')).toBeInTheDocument()
  expect(screen.queryByText('ずかんに とうろく！')).not.toBeInTheDocument()
  expect(await store.getCreature('g1-01')).toMatchObject({ count: 2, exp: 50 })
  // 連れていった子の分は別（10問 × 5 ＋ 初クリア 50）
  expect((await store.getCreature('seiryu'))?.exp).toBe(100)
})

test('catching the same creature as the companion adds the duplicate bonus to the growth', { timeout: 25000 }, async () => {
  const store = await newStore()
  await store.catchCreature('g1-01', 0, 1)
  await store.setCompanion('g1-01')
  await store.recordStageTest('g1-01', 'write', 100, 1)
  const { user, roll } = await open(store, '#/stages/g1-01/battle')
  roll.force = 0
  await defeat(user)
  // 10問 × 5 ＋ 初クリア 50 ＋ 同じ子のボーナス 50
  expect(await screen.findByText('＋150 けいけんち')).toBeInTheDocument()
  expect(screen.getByText('レベルアップ！ Lv.1 → Lv.2')).toBeInTheDocument()
  expect((await store.getCreature('g1-01'))?.exp).toBe(150)
})

test('a fallback enemy (no creature for the grade) is never rolled or caught', { timeout: 25000 }, async () => {
  const store = await newStore()
  const art = parseArtManifest({
    creatures: artFixture.creatures.filter((c) => c.kind === 'starter'),
    fallbackEnemy: { file: 'fallback-enemy.svg', name: 'fallback' },
  })
  const { user, roll } = await open(store, '#/stages/g1-01/battle', { art })
  roll.force = 0
  await defeat(user)
  expect(await screen.findByText('たおした！')).toBeInTheDocument()
  // 10問 × 5 ＋ 初クリア 50
  await screen.findByText('＋100 けいけんち')
  await new Promise((r) => setTimeout(r, 100))
  expect(roll.calls).toBe(0)
  expect(summary()).toBeUndefined()
  expect(screen.queryByText(/なかまに なりたそうに/)).not.toBeInTheDocument()
  expect(await store.getCreature('g1-01')).toBeNull()
  expect((await store.getCreature('seiryu'))?.count).toBe(1)
})

test('no catch roll when the player is knocked out', async () => {
  const store = await newStore()
  const { user, played, roll } = await open(store, '#/stages/g1-01/battle')
  roll.force = 0
  await answerRead(user, true)
  for (let i = 0; i < 3; i++) await answerRead(user, false)
  await clickWrong(user)
  expect(await screen.findByText('やられた…', undefined, { timeout: 3000 })).toBeInTheDocument()
  await screen.findByText('＋5 けいけんち', undefined, { timeout: 3000 })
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

test('a KO ends the test early: やられた…, exp for the correct answers, only answered records, no clear and no catch', { timeout: 25000 }, async () => {
  const store = await clearStages(await newStore(), 'g1-01')
  // 2つめの ステージは 敵 Lv.8。Lv.1 なら 4回 まちがえると やられる（100 ÷ (10×1.04^7×2.5) → 4）
  const { user, roll, played } = await open(store, '#/stages/g1-02/battle')
  roll.force = 0
  await answerRead(user, true)
  for (let i = 0; i < 3; i++) await answerRead(user, false)
  expect(screen.getByText('5 もんめ')).toBeInTheDocument()
  await clickWrong(user)
  // まず 戦いの場面で やられる（HP 0）。そのあと 結果画面
  expect(screen.getByRole('status')).toHaveTextContent('やられた…')
  expect(screen.getByRole('meter', { name: 'じぶんの たいりょく' })).toHaveAttribute('aria-valuenow', '0')
  expect(screen.queryByRole('button', { name: 'つぎへ' })).not.toBeInTheDocument()
  await screen.findByRole('heading', { name: 'けっか' }, { timeout: 3000 })
  expect(screen.getByText('やられた…')).toBeInTheDocument()
  expect(document.querySelector('.ending')).toHaveClass('ending--ko')
  // 1問 正解 × 5 × 1.35（Lv.1 と 敵 Lv.8）= 6.75 → 7
  expect(await screen.findByText('＋7 けいけんち')).toBeInTheDocument()
  expect((await store.getCreature('seiryu'))?.exp).toBe(7)
  expect(screen.getByText('せいかい 1もん / 5もん')).toBeInTheDocument()
  expect(document.querySelectorAll('.result-list li')).toHaveLength(5)
  expect(screen.queryByText(/ステージクリア！|たおした！|にげられた…/)).not.toBeInTheDocument()
  // 記録は 答えた 5問ぶん
  await waitFor(async () => expect((await store.listTestRecords()).length).toBe(1))
  const [rec] = await store.listTestRecords()
  expect(rec.items).toHaveLength(5)
  expect(rec).toMatchObject({ score: 1, max: 5, stageId: 'g1-02' })
  expect((await store.allStats()).length).toBe(5)
  const progress = (await store.getStageProgress(['g1-02'])).get('g1-02')
  expect(progress?.clearedAt ?? null).toBeNull()
  await new Promise((r) => setTimeout(r, 200))
  expect(roll.calls).toBe(0)
  expect(await store.getCreature('g1-01')).toBeNull()
  expect(played).not.toContain('defeat')
})

test('a KO on the last question is still a KO (not a flee)', { timeout: 25000 }, async () => {
  const store = await newStore()
  // 1つめの ステージ（Lv.1）: 4回 まちがえると やられる
  const { user } = await open(store, '#/stages/g1-01/battle')
  for (let i = 0; i < 3; i++) await answerRead(user, false)
  await clickWrong(user)
  await screen.findByRole('heading', { name: 'けっか' }, { timeout: 3000 })
  expect(screen.getByText('やられた…')).toBeInTheDocument()
  expect(screen.queryByText('にげられた…')).not.toBeInTheDocument()
})

test('exp and catch happen once per result',{ timeout: 25000 }, async () => {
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
  const { user, roll } = await open(store, '#/stages/g1-01/battle', { strict: true })
  roll.force = 0
  await defeat(user)
  await waitFor(() => expect(summary()).toBe('enemy1が なかまに なった！'), SCENE_WAIT)
  await new Promise((r) => setTimeout(r, 100))
  expect(calls).toEqual({ addExp: 1, catchCreature: 1 })
  expect(roll.calls).toBe(1)
  expect((await real.getCreature('seiryu'))?.exp).toBe(100)
  expect(await real.getCreature('g1-01')).toMatchObject({ count: 1 })
})

test('the result still works when giving exp fails', async () => {
  const real = await newStore()
  const store: Store = { ...real, addExp: () => Promise.reject(new Error('boom')) }
  const origWarn = console.warn
  console.warn = () => {}
  try {
    const { user } = await open(store, '#/stages/g1-01/battle')
    await defeat(user, 1)
    expect(await screen.findByText(/^(たおした！|クリア！)$/)).toBeInTheDocument()
    expect(screen.getByText('せいかい 10もん / 11もん')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'もういちど' })).toBeInTheDocument()
    await waitFor(() => expect(document.querySelector('.ending__player img')).not.toBeNull())
  } finally {
    console.warn = origWarn
  }
})
