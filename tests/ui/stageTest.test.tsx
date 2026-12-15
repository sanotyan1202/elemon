import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import App from '../../src/App'
import type { Se, SoundEngine } from '../../src/audio/sound'
import { seededRng } from '../../src/core/random'
import type { GradeData } from '../../src/core/types'
import { openStore, type Store } from '../../src/storage/db'
import { grade1Fixture } from '../fixtures'
import { clearPractice, goWithCompanion, makeTestContext, settled, strokeFixture, withMonster } from './testContext'

const gradeMap = Object.fromEntries(grade1Fixture.kanji.map((k) => [k.char, 1 as const]))

/** 字ごとに例文を2つ（2つ目は「〜を かく」）にしたデータ */
const doubled: GradeData = {
  ...grade1Fixture,
  examples: grade1Fixture.examples.flatMap((ex) => [
    ex,
    { ...ex, id: `${ex.id}b`, segments: [ex.segments[0], { t: 'をかく' }] },
  ]),
}

beforeEach(() => {
  window.location.hash = '#/'
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    () => ({ left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect,
  )
})
afterEach(() => vi.restoreAllMocks())

const newStore = async (): Promise<Store> => clearPractice(await withMonster(await openStore('test-stagetest-' + Math.random())))

async function open(store: Store, hash: string, data: GradeData = grade1Fixture) {
  window.location.hash = hash
  const played: Se[] = []
  const sound: SoundEngine = {
    unlock() {},
    playBgm() {},
    playSe: (s) => played.push(s),
    apply() {},
    setPaused() {},
  }
  render(
    <App
      context={makeTestContext(store, {
        loadGrade: async () => data,
        loadStrokes: async () => strokeFixture,
        gradeMap,
        rng: seededRng(5),
        sound,
      })}
    />,
  )
  await settled()
  const user = userEvent.setup()
  await goWithCompanion(user)
  await screen.findByText(/もんめ/)
  return { played, user }
}

const targetChar = (): string => {
  const target = document.querySelector('.sentence-target')
  if (target) return target.textContent!
  const blank = document.querySelector('.sentence-blank')!.textContent!
  return grade1Fixture.examples.find((e) => `（${e.targetReading}）` === blank)!.char
}

async function answerRead(user: ReturnType<typeof userEvent.setup>, correct: boolean) {
  const reading = grade1Fixture.examples.find((e) => e.char === targetChar())!.targetReading
  const btn = correct
    ? screen.getByRole('button', { name: reading })
    : screen.getAllByRole('button').find((b) => b.className.includes('choice') && b.textContent !== reading)!
  await user.click(btn)
  await user.click(await screen.findByRole('button', { name: 'つぎへ' }))
}

const area = () => screen.getByRole('img', { name: 'かく ところ' })
const drawStroke = (pts: readonly (readonly [number, number])[]) => {
  const at = (p: readonly [number, number]) => ({ pointerId: 1, clientX: p[0] * 100, clientY: p[1] * 100 })
  fireEvent.pointerDown(area(), at(pts[0]))
  pts.slice(1, -1).forEach((p) => fireEvent.pointerMove(area(), at(p)))
  fireEvent.pointerUp(area(), at(pts[pts.length - 1]))
}

async function answerWrite(user: ReturnType<typeof userEvent.setup>) {
  strokeFixture[targetChar()].pts.forEach((s) => drawStroke(s))
  await user.click(screen.getByRole('button', { name: 'こたえあわせ' }))
  await user.click(await screen.findByRole('button', { name: 'つぎへ' }))
}

/** 結果画面が 出るまで せいかいしつづける。答えた数を かえす */
async function defeatRead(user: ReturnType<typeof userEvent.setup>): Promise<number> {
  let n = 0
  while (!screen.queryByRole('heading', { name: 'けっか' }) && n < 30) {
    await answerRead(user, true)
    n++
  }
  return n
}

/** 経験値を入れておく（ボスの記録を使う） */
const seedExp = async (store: Store, exp: number) => {
  await store.addExp((await store.getCompanion())!, exp)
}

/**
 * 敵を たおすまで せいかいする回数。1年の さいしょの ステージ（Lv.1）に Lv.1 の ふつうの子
 * （どちらも こうげき 10・たいりょく 100）: 100 ÷ 10 = 10 回。耐えられる ミスは 100 ÷ 25 = 4 回
 */
const HITS = 10

test('asks each kanji of the stage once, then again until the enemy is defeated (10 correct)', async () => {
  const store = await newStore()
  const { user } = await open(store, '#/stages/g1-01/read', doubled)
  // ステージの バトルは ぜんぶの 数を 出さない
  expect(screen.getByText('1 もんめ')).toBeInTheDocument()
  const seen: string[] = []
  for (let i = 0; i < HITS; i++) {
    seen.push(targetChar())
    await answerRead(user, true)
  }
  expect([...seen.slice(0, 5)].sort()).toEqual(['一', '二', '三', '四', '五'].sort())
  // 同じ字が つづかない
  seen.forEach((c, i) => i > 0 && expect(c).not.toBe(seen[i - 1]))
  expect(await screen.findByText('せいかい 10もん / 10もん')).toBeInTheDocument()
  const records = await store.listTestRecords()
  expect(records).toHaveLength(1)
  expect(records[0]).toMatchObject({ kind: 'stage', stageId: 'g1-01', grade: 1, type: 'read', score: 10, max: 10 })
  expect(records[0].items).toHaveLength(10)
  expect((await store.getStageProgress(['g1-01'])).get('g1-01')?.bestRead).toBe(100)
})

test('a miss does not end the battle: the missed kanji comes back after the round', async () => {
  const store = await newStore()
  const { user } = await open(store, '#/stages/g1-01/read')
  expect(await screen.findByRole('meter', { name: 'てきの たいりょく' })).toHaveAttribute('aria-valuenow', '100')
  const missed = targetChar()
  await answerRead(user, false)
  for (let i = 0; i < 4; i++) await answerRead(user, true)
  // 1/10 ずつ へる。HP の 数字も（たいりょく 100、こうげき 10）
  expect(screen.getByRole('meter', { name: 'てきの たいりょく' })).toHaveAttribute('aria-valuenow', '60')
  expect(screen.getByText('60/100')).toBeInTheDocument()
  // こちらは 1回 うけた（100 − 25）
  expect(screen.getByText('75/100')).toBeInTheDocument()
  expect(screen.getByText('6 もんめ')).toBeInTheDocument()
  expect(targetChar()).toBe(missed)
  for (let i = 0; i < 6; i++) await answerRead(user, true)
  // なかまに ならなかったら「クリア！」
  expect(await screen.findByText(/^(たおした！|クリア！)$/)).toBeInTheDocument()
  expect(screen.getByText('せいかい 10もん / 11もん')).toBeInTheDocument()
})

test('7 correct answers are enough when the companion is 10+ levels above the enemy', async () => {
  const store = await newStore()
  await seedExp(store, 1000) // Lv.11、敵は Lv.1
  const { user } = await open(store, '#/stages/g1-01/read')
  await answerRead(user, true)
  expect(screen.getByRole('meter', { name: 'てきの たいりょく' })).toHaveAttribute('aria-valuenow', '86')
  for (let i = 0; i < 6; i++) await answerRead(user, true)
  expect(await screen.findByText('せいかい 7もん / 7もん')).toBeInTheDocument()
})

test('shows stage clear and the exp when the enemy of the second battle is defeated (writing is 1.2x)', async () => {
  const store = await newStore()
  await store.recordStageTest('g1-01', 'read', 100, 1)
  const { user, played } = await open(store, '#/stages/g1-01/write')
  for (let i = 0; i < HITS; i++) await answerWrite(user)
  expect(await screen.findByText('ステージクリア！')).toBeInTheDocument()
  // 1年 かき: 10問 × 6（5 の 1.2 倍）＋ 初クリア 50
  expect(screen.getByText('＋110 けいけんち')).toBeInTheDocument()
  await waitFor(() => expect(played).toContain('stageClear'))
  expect(screen.getByRole('progressbar')).toBeInTheDocument()
  expect((await store.getMonster())?.exp).toBe(110)
  expect((await store.getStageProgress(['g1-01'])).get('g1-01')?.clearedAt).not.toBeNull()
  expect(screen.getByRole('link', { name: 'ステージへ' })).toHaveAttribute('href', '#/stages/g1-01')
})

test('gives only 10% of the exp once that battle type was already won (rounded up)', async () => {
  const store = await newStore()
  await store.recordStageTest('g1-01', 'read', 100, 1)
  await store.recordStageTest('g1-01', 'write', 100, 2)
  await seedExp(store, 100)
  expect((await store.getMonster())?.exp).toBe(100)
  const { user, played } = await open(store, '#/stages/g1-01/read')
  for (let i = 0; i < HITS; i++) await answerRead(user, true)
  // Lv.2 に なったので 敵（Lv.1）への こうげきが 少し 上がる: 100 ÷ 10.4 → 10 回のまま
  expect(await screen.findByText('せいかい 10もん / 10もん')).toBeInTheDocument()
  // 10問 × 5 = 50 → 10% で 5
  expect(await screen.findByText('＋5 けいけんち')).toBeInTheDocument()
  expect(screen.queryByText('ステージクリア！')).not.toBeInTheDocument()
  expect(played).not.toContain('stageClear')
  expect((await store.getMonster())?.exp).toBe(105)
})

test('the run that first defeats the enemy is full; only the next runs of that type are 10%', async () => {
  const store = await newStore()
  const first = await open(store, '#/stages/g1-01/read')
  for (let i = 0; i < HITS; i++) await answerRead(first.user, true)
  expect(await screen.findByText('＋50 けいけんち')).toBeInTheDocument()
  expect((await store.getMonster())?.exp).toBe(50)
  // 同じ種類のもういちど: 10%
  await first.user.click(screen.getByRole('button', { name: 'もういちど' }))
  await goWithCompanion(first.user)
  await screen.findByText('1 もんめ')
  for (let i = 0; i < HITS; i++) await answerRead(first.user, true)
  expect(await screen.findByText('＋5 けいけんち')).toBeInTheDocument()
  await waitFor(async () => expect((await store.getMonster())?.exp).toBe(55))
})

test('an old score below 100 is not a defeat: full exp', async () => {
  const store = await newStore()
  await store.recordStageTest('g1-01', 'read', 80, 1)
  const { user } = await open(store, '#/stages/g1-01/read')
  for (let i = 0; i < HITS; i++) await answerRead(user, true)
  expect(await screen.findByText('＋50 けいけんち')).toBeInTheDocument()
})

test('a KO is not a defeat: bestRead stays below 100 and the exp is only for the correct answers', async () => {
  const store = await newStore()
  const { user } = await open(store, '#/stages/g1-01/read')
  for (let i = 0; i < 2; i++) await answerRead(user, true)
  // Lv.1 どうし: 4 回 まちがえると やられる
  for (let i = 0; i < 3; i++) await answerRead(user, false)
  await user.click(screen.getAllByRole('button').find((b) => b.className.includes('choice') && b.textContent !== grade1Fixture.examples.find((e) => e.char === targetChar())!.targetReading)!)
  await screen.findByRole('heading', { name: 'けっか' }, { timeout: 3000 })
  expect(screen.getByText('やられた…')).toBeInTheDocument()
  expect(await screen.findByText('＋10 けいけんち')).toBeInTheDocument()
  expect(screen.getByText('せいかい 2もん / 6もん')).toBeInTheDocument()
  expect((await store.getStageProgress(['g1-01'])).get('g1-01')?.bestRead ?? 0).toBe(0)
})

test('opening a stage test URL before clearing the practice goes to the stage detail without starting', async () => {
  const store = await withMonster(await openStore('test-stagetest-gate-' + Math.random()))
  await store.recordPractice('g1-01', 3)
  for (const type of ['read', 'write']) {
    window.location.hash = `#/stages/g1-01/${type}`
    const { unmount } = render(<App context={makeTestContext(store, { gradeMap })} />)
    expect(await screen.findByText('じゅんびを クリアすると ちょうせん できるよ（4もじ いじょう せいこう）')).toBeInTheDocument()
    expect(window.location.hash).toBe('#/stages/g1-01')
    expect(screen.queryByRole('heading', { name: 'だれを つれていく？' })).not.toBeInTheDocument()
    expect(screen.queryByText(/もんめ/)).not.toBeInTheDocument()
    unmount()
  }
  expect(await store.listTestRecords()).toHaveLength(0)
})

test('an old practice record that already reaches 80% lets the test start', async () => {
  const store = await withMonster(await openStore('test-stagetest-old-' + Math.random()))
  // 今までの記録（ルールが変わる前の練習）
  await store.recordPractice('g1-01', 4)
  const { user } = await open(store, '#/stages/g1-01/read')
  expect(screen.getByText('1 もんめ')).toBeInTheDocument()
  await answerRead(user, true)
})

test('shows level up and evolution from exp before and after', async () => {
  const store = await newStore()
  await seedExp(store, 850)
  await store.recordStageTest('g1-01', 'write', 100, 1)
  const { user, played } = await open(store, '#/stages/g1-01/read')
  // Lv.9（こうげき 13.7）なので 8 回で たおせる
  const n = await defeatRead(user)
  expect(n).toBe(8)
  expect(await screen.findByText('ステージクリア！')).toBeInTheDocument()
  expect(screen.getByText('レベルアップ！ Lv.9 → Lv.10')).toBeInTheDocument()
  expect(await screen.findByText('seiryuが しんかした！', undefined, { timeout: 4000 })).toBeInTheDocument()
  await waitFor(() => expect(played).toEqual(expect.arrayContaining(['stageClear', 'levelUp', 'evolve'])), { timeout: 4000 })
  // ステージクリア → レベルアップ → 進化 の順
  expect(played.filter((s) => ['stageClear', 'levelUp', 'evolve'].includes(s))).toEqual(['stageClear', 'levelUp', 'evolve'])
  // 850 ＋ 8問 × 5 ＋ 初クリア 50
  expect((await store.getMonster())?.exp).toBe(940)
})

test('records the stage test only after every answer is written', async () => {
  const real = await newStore()
  const answeredAtRecord: number[] = []
  const slow: Store = {
    ...real,
    recordAnswer: (...args) => new Promise((resolve) => setTimeout(() => resolve(real.recordAnswer(...args)), 50)),
    recordStageTest: async (...args) => {
      answeredAtRecord.push((await real.allStats()).length)
      return real.recordStageTest(...args)
    },
  }
  const { user } = await open(slow, '#/stages/g1-01/read')
  for (let i = 0; i < HITS; i++) await answerRead(user, true)
  expect(await screen.findByText('せいかい 10もん / 10もん')).toBeInTheDocument()
  // 字は 5 つ（2巡）
  await waitFor(() => expect(answeredAtRecord).toEqual([5]))
})

test('still shows the stage clear when reading the progress afterwards fails', async () => {
  const real = await newStore()
  await real.recordStageTest('g1-01', 'read', 100, 1)
  let recorded = false
  const flaky: Store = {
    ...real,
    recordStageTest: async (...args) => {
      const r = await real.recordStageTest(...args)
      recorded = true
      return r
    },
    getStageProgress: (ids) => (recorded ? Promise.reject(new Error('boom')) : real.getStageProgress(ids)),
  }
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const { user } = await open(flaky, '#/stages/g1-01/write')
  for (let i = 0; i < HITS; i++) await answerWrite(user)
  expect(await screen.findByText('ステージクリア！')).toBeInTheDocument()
  expect(screen.getByText('＋110 けいけんち')).toBeInTheDocument()
  expect((await real.getMonster())?.exp).toBe(110)
})

test('tells which battle is left when the stage is not cleared yet', async () => {
  const store = await newStore()
  const { user } = await open(store, '#/stages/g1-01/read')
  for (let i = 0; i < HITS; i++) await answerRead(user, true)
  expect(await screen.findByText('つぎは かきバトルで てきを たおそう')).toBeInTheDocument()
  expect(screen.queryByText('ステージクリア！')).not.toBeInTheDocument()
})

test('the old grade test URLs are gone', async () => {
  const store = await newStore()
  for (const hash of ['#/test', '#/test/1/read', '#/practice', '#/practice/1/%E4%B8%80']) {
    window.location.hash = hash
    const { unmount } = render(<App context={makeTestContext(store, { gradeMap })} />)
    expect(await screen.findByText('ページが ないよ')).toBeInTheDocument()
    unmount()
  }
})

test('records still show old grade test records', async () => {
  const store = await newStore()
  await store.saveTestRecord({ at: 1, grade: 1, type: 'read', score: 7, max: 10, items: [], kind: 'grade' })
  window.location.hash = '#/records'
  render(<App context={makeTestContext(store, { gradeMap })} />)
  expect(await screen.findByText('7/10てん')).toBeInTheDocument()
})

test('records show stage battles with the stage number and せいかい ○もん / ○もん (old 100-point records too)', async () => {
  const store = await newStore()
  const items = (results: boolean[]) => results.map((correct, i) => ({ questionId: `q${i}`, char: '一', correct }))
  // 前の 100点満点の きろく
  await store.saveTestRecord({ at: 1, grade: 1, type: 'read', score: 80, max: 100, items: items([true, true, true, true, false]), kind: 'stage', stageId: 'g1-02' })
  // 今の きろく
  await store.saveTestRecord({ at: 2, grade: 1, type: 'write', score: 10, max: 12, items: items([...Array(10).fill(true), false, false]), kind: 'stage', stageId: 'g1-01' })
  await store.saveTestRecord({ at: 3, grade: 1, type: 'read', score: 9, max: 10, items: items([...Array(9).fill(true), false]), kind: 'boss', stageId: 'g1-boss' })
  window.location.hash = '#/records'
  render(<App context={makeTestContext(store, { gradeMap })} />)
  await waitFor(() => expect(screen.getByText('ワールド1（1ねんせい） ステージ2 よみバトル')).toBeInTheDocument())
  expect(screen.getByText('せいかい 4もん / 5もん')).toBeInTheDocument()
  expect(screen.getByText('せいかい 10もん / 12もん')).toBeInTheDocument()
  expect(screen.getByText('せいかい 9もん / 10もん')).toBeInTheDocument()
  expect(screen.queryByText(/てん/)).not.toBeInTheDocument()
})
