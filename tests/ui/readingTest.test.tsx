import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import App from '../../src/App'
import { seededRng } from '../../src/core/random'
import { questionId, type GradeData } from '../../src/core/types'
import { openStore, type Store } from '../../src/storage/db'
import { grade1Fixture } from '../fixtures'
import { goWithCompanion, makeTestContext, settled, withMonster, NO_STROKES } from './testContext'

// ステージ1（一〜五）の よみテスト。共通のテストの流れ（答え・記録・保存の失敗）を見る
const READ = '#/stages/g1-01/battle'
let n = 0
const gradeMap = Object.fromEntries(grade1Fixture.kanji.map((k) => [k.char, 1 as const]))

const newStore = async (name: string): Promise<Store> =>
  withMonster(await openStore(`test-reading-${name}-${n++}-${Math.random()}`))

async function setup(data: GradeData = grade1Fixture, hash = READ) {
  window.location.hash = hash
  const store = await newStore('setup')
  render(<App context={makeTestContext(store, { ...NO_STROKES, loadGrade: async () => data, gradeMap, rng: seededRng(7) })} />)
  await settled()
  return { store, user: userEvent.setup(), data }
}

const currentExample = (data: GradeData) => {
  const char = document.querySelector('.sentence-target')!.textContent!
  return data.examples.find((e) => e.char === char)!
}

async function startTest(user: ReturnType<typeof userEvent.setup>) {
  await goWithCompanion(user)
  await screen.findByText(/もんめ/)
}

async function answerCorrectly(user: ReturnType<typeof userEvent.setup>, data: GradeData) {
  const ex = currentExample(data)
  await user.click(screen.getByRole('button', { name: ex.targetReading }))
  await user.click(await screen.findByRole('button', { name: 'つぎへ' }))
}

beforeEach(() => {
  window.location.hash = '#/'
})

/** Lv.1 どうしで 敵を たおすのに 要る せいかい（たいりょく 100 ÷ こうげき 10） */
const HITS = 10

test('毎回正解を選ぶと 敵を たおして 記録が1件保存される', async () => {
  const { store, user, data } = await setup()
  await startTest(user)
  for (let i = 0; i < HITS; i++) await answerCorrectly(user, data)
  expect(await screen.findByText('せいかい 10もん / 10もん')).toBeInTheDocument()
  const records = await store.listTestRecords()
  expect(records).toHaveLength(1)
  expect(records[0]).toMatchObject({ score: 10, max: 10, grade: 1, type: 'read' })
  expect(records[0].items).toHaveLength(10)
})

test('不正解だと ✕ と正しい読みが出て wrong が1になる', async () => {
  const { store, user, data } = await setup()
  await startTest(user)
  const ex = currentExample(data)
  const wrongChoice = screen
    .getAllByRole('button')
    .find((b) => b.className.includes('choice') && b.textContent !== ex.targetReading)!
  await user.click(wrongChoice)
  expect(screen.getByText(/✕/)).toBeInTheDocument()
  expect(screen.getByText(`せいかいは「${ex.targetReading}」`)).toBeInTheDocument()
  const stat = (await store.getStats([questionId(ex.id, 'read')])).get(questionId(ex.id, 'read'))
  expect(stat?.wrong).toBe(1)
})

test('正解すると 〇 せいかい！ が出る', async () => {
  const { user, data } = await setup()
  await startTest(user)
  await user.click(screen.getByRole('button', { name: currentExample(data).targetReading }))
  expect(screen.getByText('〇 せいかい！')).toBeInTheDocument()
})

describe('auto-advance after a correct answer', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  const fake = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  // 「○ もんめ」（うしろの 問題の 種類「よみ」は のぞく）
  const progress = () => document.querySelector('.progress')?.firstChild?.textContent
  const pickRight = (data: GradeData) =>
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: currentExample(data).targetReading }))
    })
  const wait = (ms: number) =>
    act(() => {
      vi.advanceTimersByTime(ms)
    })

  test('a correct answer moves on by itself after about 1.2 s, but つぎへ still works at once', async () => {
    const { user, data } = await setup()
    await startTest(user)
    fake()
    pickRight(data)
    expect(screen.getByText('〇 せいかい！')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'つぎへ' })).toBeInTheDocument()
    wait(1000)
    expect(progress()).toBe('1 もんめ')
    wait(300)
    expect(progress()).toBe('2 もんめ')
    // つぎへ を押すと すぐ。あとから タイマーが来ても 2問 すすまない
    pickRight(data)
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'つぎへ' }))
    })
    expect(progress()).toBe('3 もんめ')
    wait(2000)
    expect(progress()).toBe('3 もんめ')
    expect(screen.queryByText('〇 せいかい！')).not.toBeInTheDocument()
  })

  test('a wrong answer waits for つぎへ', async () => {
    const { user, data } = await setup()
    await startTest(user)
    fake()
    const ex = currentExample(data)
    const wrong = screen.getAllByRole('button').find((b) => b.className.includes('choice') && b.textContent !== ex.targetReading)!
    act(() => {
      fireEvent.click(wrong)
    })
    wait(5000)
    expect(progress()).toBe('1 もんめ')
    expect(screen.getByText(/✕/)).toBeInTheDocument()
  })

  test('the last correct answer goes to the result by itself', async () => {
    const { user, data } = await setup()
    await startTest(user)
    fake()
    for (let i = 0; i < HITS; i++) {
      pickRight(data)
      wait(1300)
    }
    vi.useRealTimers()
    expect(await screen.findByText('せいかい 10もん / 10もん')).toBeInTheDocument()
  })

  test('with reduced motion the wait is about 0.6 s', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }))
    const { user, data } = await setup()
    await startTest(user)
    fake()
    pickRight(data)
    wait(500)
    expect(progress()).toBe('1 もんめ')
    wait(200)
    expect(progress()).toBe('2 もんめ')
  })
})

test('選択肢を続けてクリックしても1回しか数えない', async () => {
  const { store, user, data } = await setup()
  await startTest(user)
  const ex = currentExample(data)
  const btn = screen.getByRole('button', { name: ex.targetReading })
  act(() => {
    fireEvent.click(btn)
    fireEvent.click(btn)
  })
  const total = async () => {
    const stat = (await store.getStats([questionId(ex.id, 'read')])).get(questionId(ex.id, 'read'))
    return (stat?.wrong ?? 0) + (stat?.right ?? 0)
  }
  await waitFor(async () => expect(await total()).toBe(1))
  await new Promise((r) => setTimeout(r, 50))
  expect(await total()).toBe(1)
})

test('途中でステージに戻ると記録は保存されず 答えた分の stat は残る', async () => {
  const { store, user, data } = await setup()
  await startTest(user)
  const ids: string[] = []
  for (let i = 0; i < 2; i++) {
    ids.push(questionId(currentExample(data).id, 'read'))
    await answerCorrectly(user, data)
  }
  await user.click(screen.getByRole('link', { name: 'ステージへ' }))
  expect(await store.listTestRecords()).toHaveLength(0)
  expect((await store.getStats(ids)).size).toBe(2)
})

test('問題が0件なら もんだいが まだ ないよ と出て、記録は保存されない', async () => {
  const empty: GradeData = { ...grade1Fixture, examples: [] }
  const { store } = await setup(empty)
  expect(await screen.findByText('もんだいが まだ ないよ')).toBeInTheDocument()
  expect(screen.queryByText(/もんめ/)).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'ステージへ' })).toBeInTheDocument()
  expect(await store.listTestRecords()).toHaveLength(0)
})

test('StrictMode でも記録は1件だけ保存される', async () => {
  window.location.hash = READ
  const store = await newStore('strict')
  const user = userEvent.setup()
  render(
    <StrictMode>
      <App context={makeTestContext(store, { ...NO_STROKES, gradeMap, rng: seededRng(3) })} />
    </StrictMode>,
  )
  await settled()
  await startTest(user)
  for (let i = 0; i < HITS; i++) await answerCorrectly(user, grade1Fixture)
  expect(await screen.findByText('せいかい 10もん / 10もん')).toBeInTheDocument()
  expect(await store.listTestRecords()).toHaveLength(1)
})

test('記録の保存に失敗したら 結果画面に のこせなかったよ と出る', async () => {
  window.location.hash = READ
  const real = await newStore('savefail')
  const failing: Store = { ...real, saveTestRecord: async () => { throw new Error('quota') } }
  const user = userEvent.setup()
  render(<App context={makeTestContext(failing, { ...NO_STROKES, gradeMap, rng: seededRng(3) })} />)
  await settled()
  await startTest(user)
  for (let i = 0; i < HITS; i++) await answerCorrectly(user, grade1Fixture)
  expect(await screen.findByText('せいかい 10もん / 10もん')).toBeInTheDocument()
  expect(await screen.findByText('きろくを のこせなかったよ')).toBeInTheDocument()
})

test('記録画面に保存済みの記録が出る / 無ければメッセージ', async () => {
  const { store, user } = await setup(grade1Fixture, '#/')
  await user.click(screen.getByRole('link', { name: 'きろく' }))
  expect(await screen.findByText('まだ きろくが ないよ')).toBeInTheDocument()
  await store.saveTestRecord({ at: new Date(2026, 11, 3, 9, 5).getTime(), grade: 1, type: 'read', score: 70, max: 100, items: [] })
  await user.click(screen.getByRole('link', { name: 'ホームへ' }))
  await user.click(screen.getByRole('link', { name: 'きろく' }))
  expect(await screen.findByText('12/3 09:05')).toBeInTheDocument()
  expect(screen.getByText('ワールド1（1ねんせい）')).toBeInTheDocument()
  expect(screen.getByText('よみ')).toBeInTheDocument()
  expect(screen.getByText('70/100てん')).toBeInTheDocument()
})

test('きろくが のこせない環境ではホームに注意が出る', async () => {
  window.location.hash = '#/'
  const real = await withMonster(await openStore('test-unavail-' + Math.random()))
  render(<App context={makeTestContext({ ...real, available: false }, { ...NO_STROKES, gradeMap })} />)
  await settled()
  expect(screen.getByText('この ブラウザでは きろくが のこせません')).toBeInTheDocument()
})
