import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import App from '../../src/App'
import type { Bgm, Se, SoundEngine } from '../../src/audio/sound'
import { parseArtManifest } from '../../src/core/art'
import { seededRng } from '../../src/core/random'
import { questionId } from '../../src/core/types'
import { openStore, type Store } from '../../src/storage/db'
import { grade1Fixture } from '../fixtures'
import { goWithCompanion, makeTestContext, settled, strokeFixture, withMonster } from './testContext'

const gradeMap = Object.fromEntries(grade1Fixture.kanji.map((k) => [k.char, 1 as const]))

const starter = (sp: string) => ({
  id: sp,
  name: sp,
  kind: 'starter',
  forms: [1, 2, 3].map((n) => `monsters/${sp}-${n}.svg`),
})
const art = parseArtManifest({
  creatures: [
    starter('seiryu'),
    starter('byakko'),
    starter('suzaku'),
    { id: 'g1-01', name: 'enemy1', kind: 'enemy', grade: 1, forms: ['enemies/g1-01.svg', 'enemies/g1-01-2.svg', 'enemies/g1-01-3.svg'] },
    { id: 'g1-boss', name: 'おにおやぶん', kind: 'boss', grade: 1, forms: ['bosses/g1.svg', 'bosses/g1-2.svg', 'bosses/g1-3.svg'] },
    { id: 'g1-boss-s1', name: 'おにおやぶん・ひかり', kind: 'boss', grade: 1, variantOf: 'g1-boss', forms: ['bosses/g1-s1.svg'] },
    { id: 'g1-boss-s2', name: 'おにおやぶん・かげ', kind: 'boss', grade: 1, variantOf: 'g1-boss', forms: ['bosses/g1-s2.svg'] },
  ],
  fallbackEnemy: { file: 'fallback-enemy.svg', name: 'fallback' },
})

beforeEach(() => {
  window.location.hash = '#/'
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    () => ({ left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect,
  )
})
afterEach(() => vi.restoreAllMocks())

const READ_WRONG = ['一', '二', '三', '四', '五']
const WRITE_WRONG = ['六', '七', '八', '九', '十']

/** 2つのステージをクリア（経験値 200）し、5字は読み・5字は書きを まちがえておく */
async function readyStore(): Promise<Store> {
  const store = await withMonster(await openStore('test-boss-' + Math.random()))
  for (const id of ['g1-01', 'g1-02']) {
    await store.recordStageTest(id, 'read', 100, 1)
    await store.recordStageTest(id, 'write', 100, 2)
    await store.addExp((await store.getCompanion())!, 100)
  }
  for (const ex of grade1Fixture.examples) {
    const type = READ_WRONG.includes(ex.char) ? 'read' : 'write'
    await store.recordAnswer(questionId(ex.id, type), ex.char, type, false, 3)
  }
  return store
}

let currentRoll: { calls: number } | null = null

/** 問題を作るまでは seededRng、force を入れたらその値を返す（捕まえる・色ちがいの抽選を決める） */
function controlledRng() {
  const base = seededRng(7)
  const c = { force: null as number | null, calls: 0 }
  const rng = () => {
    if (c.force === null) return base()
    c.calls++
    return c.force
  }
  return { rng, c }
}

async function open(store: Store, hash = '#/stages/g1-boss/boss') {
  window.location.hash = hash
  const { rng, c: roll } = controlledRng()
  currentRoll = roll
  const played: Se[] = []
  const bgm: (Bgm | null)[] = []
  const sound: SoundEngine = {
    unlock() {},
    playBgm: (b) => bgm.push(b),
    playSe: (s) => played.push(s),
    apply() {},
    setPaused() {},
  }
  render(
    <App
      context={makeTestContext(store, {
        loadGrade: async () => grade1Fixture,
        loadStrokes: async () => strokeFixture,
        gradeMap,
        rng,
        sound,
        art,
      })}
    />,
  )
  await settled()
  return { played, bgm, roll, user: userEvent.setup() }
}

const targetChar = (): string => {
  const target = document.querySelector('.sentence-target')
  if (target) return target.textContent!
  const blank = document.querySelector('.sentence-blank')!.textContent!
  return grade1Fixture.examples.find((e) => `（${e.targetReading}）` === blank)!.char
}

const area = () => screen.getByRole('img', { name: 'かく ところ' })
const drawStroke = (pts: readonly (readonly [number, number])[]) => {
  const at = (p: readonly [number, number]) => ({ pointerId: 1, clientX: p[0] * 100, clientY: p[1] * 100 })
  fireEvent.pointerDown(area(), at(pts[0]))
  pts.slice(1, -1).forEach((p) => fireEvent.pointerMove(area(), at(p)))
  fireEvent.pointerUp(area(), at(pts[pts.length - 1]))
}

/** 今の問題に答える。読みなら 'read'、書きなら 'write' を返す */
async function answer(user: ReturnType<typeof userEvent.setup>, correct: boolean, next = true): Promise<'read' | 'write'> {
  const char = targetChar()
  if (document.querySelector('.choices')) {
    const reading = grade1Fixture.examples.find((e) => e.char === char)!.targetReading
    const btn = correct
      ? screen.getByRole('button', { name: reading })
      : screen.getAllByRole('button').find((b) => b.className.includes('choice') && b.textContent !== reading)!
    await user.click(btn)
    if (next) await user.click(await screen.findByRole('button', { name: 'つぎへ' }))
    return 'read'
  }
  const pts = correct ? strokeFixture[char].pts : [[[0.1, 0.9], [0.9, 0.1]] as const]
  pts.forEach((s) => drawStroke(s))
  await user.click(screen.getByRole('button', { name: 'こたえあわせ' }))
  if (next) {
    await user.click(await screen.findByRole('button', { name: 'つぎへ' }))
    // 書く問題で まちがえたら なぞり練習（ここでは 1本 まちがえて 回復しない）
    if (!correct && document.querySelector('.heal-practice')) await traceHeal(char, false)
  }
  return 'write'
}

/** なぞり練習を おえて、つぎの 問題まで まつ。clean なら まちがえずに なぞる（回復） */
async function traceHeal(char: string, clean: boolean) {
  if (!clean) drawStroke([[0.05, 0.95], [0.1, 0.9]])
  strokeFixture[char].pts.forEach((s) => drawStroke(s))
  await waitFor(() => expect(document.querySelector('.heal-practice')).toBeNull(), { timeout: 3000 })
}

/** 結果画面まで 正解しつづける。答えた数を かえす */
async function defeatBoss(user: ReturnType<typeof userEvent.setup>): Promise<number> {
  let n = 0
  while (!screen.queryByRole('heading', { name: 'けっか' }) && n < 40) {
    // 抽選の 回数だけ 数えるよう、答える前に 0 に（もう一度 出た よみの問題は 選択肢を まぜなおす）
    if (currentRoll) currentRoll.calls = 0
    await answer(user, true)
    n++
  }
  return n
}

/**
 * ボス（stats なし → こうげき 12・たいりょく 130）は Lv.10: たいりょく 185。こちらは Lv.3（経験値 200。こうげき 10.8）
 * → 17 回 → 上限 13 回。耐えられる ミスは 108 ÷ (12 × 1.42 × 2.5) → 3 回
 */
const BOSS_HITS = 13

test('the boss mixes reading and writing questions and is defeated with the needed correct answers', async () => {
  const store = await readyStore()
  expect((await store.getMonster())?.exp).toBe(200)
  const { user, played, bgm } = await open(store)
  await goWithCompanion(user)
  expect(await screen.findByText('1 もんめ')).toBeInTheDocument()
  expect(bgm).toContain('boss')
  // 敵はボス（大きめ）
  expect(await screen.findByRole('meter', { name: 'てきの たいりょく' })).toHaveAttribute('aria-valuenow', '100')
  expect(document.querySelector('.battle--boss .battle__side--enemy .battle__name')?.textContent).toBe('おにおやぶん')
  expect(document.querySelector('.battle--boss .battle__side--enemy .battle__level')?.textContent).toBe('Lv.10')
  expect(document.querySelector('.battle__side--player .battle__hpnum')?.textContent).toBe('108/108')
  expect(document.querySelector('.battle__side--enemy .battle__hpnum')?.textContent).toBe('185/185')

  const asked: Record<string, 'read' | 'write'> = {}
  for (let i = 0; i < 10; i++) {
    const char = targetChar()
    asked[char] = await answer(user, true)
    if (i === 0) expect(screen.getByRole('meter', { name: 'てきの たいりょく' })).toHaveAttribute('aria-valuenow', '92')
  }
  // まちがえたほうの種類で出る
  READ_WRONG.forEach((c) => expect(asked[c], c).toBe('read'))
  WRITE_WRONG.forEach((c) => expect(asked[c], c).toBe('write'))
  // 10問で まだ たおれない。2巡めへ
  expect(screen.getByText('11 もんめ')).toBeInTheDocument()
  expect(await defeatBoss(user)).toBe(BOSS_HITS - 10)

  expect(await screen.findByText(/^(たおした！|クリア！)$/)).toBeInTheDocument()
  expect(await screen.findByText('ボス クリア！')).toBeInTheDocument()
  // (13問 × 5 ＋ ボスの ボーナス 250) × レベルの差（Lv.3 と Lv.10 で 7 → 1.35 倍）= 425.25 → 426
  expect(screen.getByText('＋426 けいけんち')).toBeInTheDocument()
  expect(screen.getByText('レベルアップ！ Lv.3 → Lv.6')).toBeInTheDocument()
  expect(screen.getByText('せいかい 13もん / 13もん')).toBeInTheDocument()
  expect(screen.getByRole('progressbar')).toBeInTheDocument()
  await waitFor(() => expect(played).toContain('stageClear'))
  expect((await store.getMonster())?.exp).toBe(626)
  const p = (await store.getStageProgress(['g1-boss'])).get('g1-boss')
  expect(p).toMatchObject({ bossBest: 13 })
  expect(p?.clearedAt).not.toBeNull()
  const records = await store.listTestRecords()
  expect(records[0]).toMatchObject({ kind: 'boss', stageId: 'g1-boss', grade: 1, score: 13, max: 13 })
  expect(records[0].items).toHaveLength(13)
  // 答えはそれぞれの種類で苦手度に記録する
  const stats = await store.allStats()
  expect(stats.find((s) => s.char === '六' && s.type === 'write')?.right).toBeGreaterThanOrEqual(1)
  expect(stats.find((s) => s.char === '一' && s.type === 'read')?.right).toBeGreaterThanOrEqual(1)
  expect(stats.find((s) => s.char === '六' && s.type === 'read')).toBeUndefined()
  expect(screen.getByRole('link', { name: 'ステージへ' })).toHaveAttribute('href', '#/stages')
})

test('a miss does not end the boss battle; being knocked out does, with only the exp for correct answers', async () => {
  const store = await readyStore()
  const { user } = await open(store)
  await goWithCompanion(user)
  await screen.findByText('1 もんめ')
  for (let i = 0; i < 4; i++) await answer(user, true)
  await answer(user, false)
  await answer(user, false)
  expect(screen.getByText('7 もんめ')).toBeInTheDocument()
  // 3 回めの ミスで やられる
  await answer(user, false, false)
  await screen.findByRole('heading', { name: 'けっか' }, { timeout: 3000 })
  expect(screen.getByText('やられた…')).toBeInTheDocument()
  expect(screen.getByText('せいかい 4もん / 7もん')).toBeInTheDocument()
  await new Promise((r) => setTimeout(r, 50))
  expect(screen.queryByText('ボス クリア！')).not.toBeInTheDocument()
  // 4問 × 5 = 20 × 1.35（Lv.3 と ボス Lv.10）→ 27
  await waitFor(async () => expect((await store.getMonster())?.exp).toBe(227))
  expect((await store.getStageProgress(['g1-boss'])).get('g1-boss')).toMatchObject({ bossBest: 4, clearedAt: null })

  await user.click(screen.getByRole('button', { name: 'もういちど' }))
  await goWithCompanion(user)
  expect(await screen.findByText('1 もんめ')).toBeInTheDocument()
})

test('a wrong writing question in the boss battle is followed by the tracing heal (reading misses are not)', async () => {
  const store = await readyStore()
  const { user } = await open(store)
  await goWithCompanion(user)
  await screen.findByText('1 もんめ')
  // よみを まちがえても なぞり練習は 出ない
  while (!document.querySelector('.choices')) await answer(user, true)
  await answer(user, false)
  expect(document.querySelector('.heal-practice')).toBeNull()
  expect(document.querySelector('.battle__side--player .battle__hpnum')?.textContent).toBe('72/108')
  // かきを まちがえると なぞり練習。まちがえずに なぞると 敵の こうげき 半分 回復
  while (document.querySelector('.choices')) await answer(user, true)
  const char = targetChar()
  await answer(user, false, false)
  await user.click(await screen.findByRole('button', { name: 'つぎへ' }))
  expect(document.querySelector('.heal-practice__char')?.textContent).toBe(char)
  expect(document.querySelector('.battle__side--player .battle__hpnum')?.textContent).toBe('36/108')
  await traceHeal(char, true)
  expect(document.querySelector('.battle__side--player .battle__hpnum')?.textContent).toBe('54/108')
})

test('a boss defeated with misses is still cleared; the catch chance is 100% minus 20% per miss like stages (2 misses: 60%)', { timeout: 20000 }, async () => {
  const store = await readyStore()
  const r = await open(store)
  await goWithCompanion(r.user)
  await screen.findByText('1 もんめ')
  r.roll.force = 0.59
  await answer(r.user, false)
  await answer(r.user, false)
  await defeatBoss(r.user)
  expect(await screen.findByText('ボス クリア！')).toBeInTheDocument()
  expect(screen.getByText('せいかい 13もん / 15もん')).toBeInTheDocument()
  await waitFor(() => expect(document.querySelector('.catch-summary')?.textContent).toMatch(/なかまに なった/), { timeout: 9000 })
})

test('the boss is locked until every stage of the grade is cleared', async () => {
  const store = await withMonster(await openStore('test-boss-locked-' + Math.random()))
  await store.recordStageTest('g1-01', 'read', 100, 1)
  await store.recordStageTest('g1-01', 'write', 100, 2)
  await open(store)
  expect(await screen.findByText(/ステージを ぜんぶ クリアすると ちょうせん できるよ（あと \d+こ）/)).toBeInTheDocument()
})

/** ボスを一度クリアした store（2回目以降の挑戦） */
async function clearedBossStore(): Promise<Store> {
  const store = await readyStore()
  await store.recordBoss('g1-boss', 10, 10, 4)
  return store
}

const summary = () => document.querySelector('.catch-summary')?.textContent
const SCENE_WAIT = { timeout: 9000 }

/** 全部 正解して たおし、捕まえる演出が始まるまで */
async function winBoss(store: Store, force: number) {
  const r = await open(store)
  await goWithCompanion(r.user)
  await screen.findByText('1 もんめ')
  // 戦いの間は ふつうの色のボス
  expect(document.querySelector('.battle__side--enemy .battle__name')?.textContent).toBe('おにおやぶん')
  r.roll.force = force
  await defeatBoss(r.user)
  expect(await screen.findByText(/^(たおした！|クリア！)$/)).toBeInTheDocument()
  return r
}

test('a cleared boss gives only 50% of the exp the second time', async () => {
  const store = await clearedBossStore()
  await winBoss(store, 0.99)
  // 13問 × 5 = 65 × 1.35（Lv.3 と ボス Lv.10）× 50% = 43.875 → 44。ボーナスもなし
  expect(await screen.findByText('＋44 けいけんち')).toBeInTheDocument()
  expect(screen.queryByText('ボス クリア！')).not.toBeInTheDocument()
  expect((await store.getMonster())?.exp).toBe(244)
})

test('a shiny boss (s1) is revealed only on the result after a successful catch', { timeout: 20000 }, async () => {
  const store = await clearedBossStore()
  const { played, roll } = await winBoss(store, 0)
  // 結果が出るまでは ふつうの色。色ちがいの名前も絵も出ない
  await waitFor(() => expect(document.querySelector('.ending .friend--intro')).not.toBeNull(), SCENE_WAIT)
  expect(screen.queryByText(/いろが ちがう/)).not.toBeInTheDocument()
  expect(screen.queryByRole('img', { name: 'おにおやぶん・ひかり' })).not.toBeInTheDocument()
  expect(document.querySelector('.ending__enemy img')).toHaveAttribute('src', 'art/bosses/g1.svg')
  await screen.findByText('…あれ？ いろが ちがう！', undefined, SCENE_WAIT)
  expect(played).toContain('shiny')
  expect(summary()).toBeUndefined()
  await waitFor(() => expect(summary()).toBe('いろちがいの おにおやぶんが なかまに なった！'), SCENE_WAIT)
  expect(document.querySelector('.ending .friend__text')?.textContent).toBe('いろちがいの おにおやぶんが なかまに なった！')
  expect(screen.getByRole('img', { name: 'おにおやぶん・ひかり' })).toHaveAttribute('src', 'art/bosses/g1-s1.svg')
  expect(screen.getByText('ずかんに とうろく！')).toBeInTheDocument()
  expect(await store.getCreature('g1-boss-s1')).toMatchObject({ count: 1 })
  expect(await store.getCreature('g1-boss')).toBeNull()
  // 捕まえる抽選と 色ちがいの抽選
  expect(roll.calls).toBe(2)
})

test('the other shiny (s2) comes with a roll between 5% and 10%', { timeout: 20000 }, async () => {
  const store = await clearedBossStore()
  await winBoss(store, 0.07)
  await waitFor(() => expect(summary()).toBe('いろちがいの おにおやぶんが なかまに なった！'), SCENE_WAIT)
  expect(await store.getCreature('g1-boss-s2')).toMatchObject({ count: 1 })
  expect(await store.getCreature('g1-boss-s1')).toBeNull()
})

test('a normal boss catch at 10% or more has no shiny reveal', { timeout: 20000 }, async () => {
  const store = await clearedBossStore()
  const { played } = await winBoss(store, 0.2)
  await waitFor(() => expect(summary()).toBe('おにおやぶんが なかまに なった！'), SCENE_WAIT)
  expect(played).not.toContain('shiny')
  expect(screen.queryByText(/いろが ちがう/)).not.toBeInTheDocument()
  expect(await store.getCreature('g1-boss')).toMatchObject({ count: 1 })
  expect(await store.getCreature('g1-boss-s1')).toBeNull()
})

test('no shiny roll when the boss catch fails (1 miss: 80%)', { timeout: 20000 }, async () => {
  const store = await clearedBossStore()
  const r = await open(store)
  const { roll } = r
  await goWithCompanion(r.user)
  await screen.findByText('1 もんめ')
  roll.force = 0.8
  await answer(r.user, false)
  await defeatBoss(r.user)
  expect(await screen.findByText('クリア！')).toBeInTheDocument()
  await new Promise((r) => setTimeout(r, 300))
  expect(summary()).toBeUndefined()
  expect(screen.queryByText(/さっていった|にげ/)).not.toBeInTheDocument()
  expect(roll.calls).toBe(1)
  expect(await store.getCreature('g1-boss-s1')).toBeNull()
  expect(await store.getCreature('g1-boss-s2')).toBeNull()
})

test('records show the boss test', async () => {
  const store = await withMonster(await openStore('test-boss-records-' + Math.random()))
  await store.saveTestRecord({ at: 1, grade: 1, type: 'read', score: 100, max: 100, items: [], kind: 'boss', stageId: 'g1-boss' })
  window.location.hash = '#/records'
  render(<App context={makeTestContext(store, { gradeMap })} />)
  await waitFor(() => expect(screen.getByText(recordLabel('ワールド1（10きゅう） ボス'))).toBeInTheDocument())
})

/** きろくの なまえ（ことばごとに 折れない span に わけて いる） */
function recordLabel(text: string) {
  return (_: string, el: Element | null) => !!el?.classList.contains('records__label') && el.textContent === text
}

test('the boss is recorded as met when the battle starts (its shiny variants are not)', async () => {
  const store = await readyStore()
  const { user } = await open(store)
  await goWithCompanion(user)
  await screen.findByText(/もんめ/)
  await waitFor(async () => expect((await store.allMet()).map((m) => m.id)).toEqual(['g1-boss']))
})
