import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test } from 'vitest'
import App from '../../src/App'
import { seededRng } from '../../src/core/random'
import { questionId, type GradeData } from '../../src/core/types'
import { openStore, type Store } from '../../src/storage/db'
import { grade1Fixture, tinyFixture } from '../fixtures'
import { makeTestContext, settled, withMonster } from './testContext'

let n = 0
const gradeMap = Object.fromEntries(grade1Fixture.kanji.map((k) => [k.char, 1 as const]))

async function setup(data: GradeData = grade1Fixture, hash = '#/') {
  window.location.hash = hash
  const store = await withMonster(await openStore('test-reading-' + n++ + '-' + Math.random()))
  render(<App context={makeTestContext(store, { loadGrade: async () => data, gradeMap, rng: seededRng(7) })} />)
  await settled()
  return { store, user: userEvent.setup(), data }
}

const currentExample = (data: GradeData) => {
  const char = document.querySelector('.sentence-target')!.textContent!
  return data.examples.find((e) => e.char === char)!
}

async function startTest(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('link', { name: 'がくねんテスト' }))
  await user.click(screen.getByRole('link', { name: '1ねん' }))
  await user.click(screen.getByRole('link', { name: 'よみ' }))
  await screen.findByText(/もんめ/)
}

async function answerCorrectly(user: ReturnType<typeof userEvent.setup>, data: GradeData) {
  const ex = currentExample(data)
  await user.click(screen.getByRole('button', { name: ex.targetReading }))
  await user.click(await screen.findByRole('button', { name: 'つぎへ' }))
}

let store: Store
beforeEach(() => {
  window.location.hash = '#/'
})

test('毎回正解を選ぶと 100てん で記録が1件保存される', async () => {
  const { store: s, user, data } = await setup()
  store = s
  await startTest(user)
  for (let i = 0; i < 10; i++) await answerCorrectly(user, data)
  expect(await screen.findByText(/100てん \/ 100てん/)).toBeInTheDocument()
  const records = await store.listTestRecords()
  expect(records).toHaveLength(1)
  expect(records[0]).toMatchObject({ score: 100, max: 100, grade: 1, type: 'read' })
  expect(records[0].items).toHaveLength(10)
})

test('不正解だと ✕ と正しい読みが出て wrong が1になる', async () => {
  const { store: s, user, data } = await setup()
  await startTest(user)
  const ex = currentExample(data)
  const wrongChoice = screen
    .getAllByRole('button')
    .find((b) => b.className.includes('choice') && b.textContent !== ex.targetReading)!
  await user.click(wrongChoice)
  expect(screen.getByText(/✕/)).toBeInTheDocument()
  expect(screen.getByText(`せいかいは「${ex.targetReading}」`)).toBeInTheDocument()
  const stat = (await s.getStats([questionId(ex.id, 'read')])).get(questionId(ex.id, 'read'))
  expect(stat?.wrong).toBe(1)
})

test('正解すると 〇 せいかい！ が出る', async () => {
  const { user, data } = await setup()
  await startTest(user)
  await user.click(screen.getByRole('button', { name: currentExample(data).targetReading }))
  expect(screen.getByText('〇 せいかい！')).toBeInTheDocument()
})

test('送り仮名つき: 「上がる」を強調し 正解は「あがる」', async () => {
  const data: GradeData = {
    grade: 1,
    kanji: [{ char: '上', grade: 1, readings: ['うえ', 'あ.がる', 'のぼ.る'], strokeCount: 3 }],
    examples: [
      {
        id: 'u1',
        char: '上',
        segments: [{ t: 'かいだんを' }, { t: '上', r: 'あ', target: true }, { t: 'がる' }],
        targetReading: 'あ',
        okurigana: 'がる',
      },
    ],
  }
  const { user } = await setup(data)
  await startTest(user)
  expect(document.querySelector('.sentence-target')!.textContent).toBe('上がる')
  expect(screen.queryByRole('button', { name: 'あ' })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'あがる' }))
  expect(screen.getByText('〇 せいかい！')).toBeInTheDocument()
  expect(screen.getByText('せいかいは「あがる」')).toBeInTheDocument()
})

test('選択肢を続けてクリックしても1回しか数えない', async () => {
  const { store: s, user, data } = await setup()
  await startTest(user)
  const ex = currentExample(data)
  const btn = screen.getByRole('button', { name: ex.targetReading })
  act(() => {
    fireEvent.click(btn)
    fireEvent.click(btn)
  })
  const total = async () => {
    const stat = (await s.getStats([questionId(ex.id, 'read')])).get(questionId(ex.id, 'read'))
    return (stat?.wrong ?? 0) + (stat?.right ?? 0)
  }
  await waitFor(async () => expect(await total()).toBe(1))
  await new Promise((r) => setTimeout(r, 50))
  expect(await total()).toBe(1)
})

test('途中でホームに戻ると記録は保存されず 答えた分の stat は残る', async () => {
  const { store: s, user, data } = await setup()
  await startTest(user)
  const ids: string[] = []
  for (let i = 0; i < 2; i++) {
    ids.push(questionId(currentExample(data).id, 'read'))
    await answerCorrectly(user, data)
  }
  await user.click(screen.getByRole('link', { name: 'ホームへ' }))
  expect(await s.listTestRecords()).toHaveLength(0)
  expect((await s.getStats(ids)).size).toBe(2)
})

test('3字だけのデータは3問で終わり 30てん / 30てん', async () => {
  const { store: s, user, data } = await setup(tinyFixture)
  await startTest(user)
  for (let i = 0; i < 3; i++) await answerCorrectly(user, data)
  expect(await screen.findByText('30てん / 30てん')).toBeInTheDocument()
  expect(await s.listTestRecords()).toHaveLength(1)
})

test('問題が0件なら もんだいが まだ ないよ と出て、記録は保存されない', async () => {
  const empty: GradeData = { ...grade1Fixture, examples: [] }
  const { store: s, user } = await setup(empty)
  await user.click(screen.getByRole('link', { name: 'がくねんテスト' }))
  await user.click(screen.getByRole('link', { name: '1ねん' }))
  await user.click(screen.getByRole('link', { name: 'よみ' }))
  expect(await screen.findByText('もんだいが まだ ないよ')).toBeInTheDocument()
  expect(screen.queryByText(/もんめ/)).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'ホームへ' })).toBeInTheDocument()
  expect(await s.listTestRecords()).toHaveLength(0)
})

test('StrictMode でも記録は1件だけ保存される', async () => {
  window.location.hash = '#/'
  const store = await withMonster(await openStore('test-strict-' + Math.random()))
  const user = userEvent.setup()
  render(
    <StrictMode>
      <App context={makeTestContext(store, { loadGrade: async () => tinyFixture, gradeMap, rng: seededRng(3) })} />
    </StrictMode>,
  )
  await settled()
  await startTest(user)
  for (let i = 0; i < 3; i++) await answerCorrectly(user, tinyFixture)
  expect(await screen.findByText('30てん / 30てん')).toBeInTheDocument()
  expect(await store.listTestRecords()).toHaveLength(1)
})

test('記録の保存に失敗したら 結果画面に のこせなかったよ と出る', async () => {
  window.location.hash = '#/'
  const real = await withMonster(await openStore('test-savefail-' + Math.random()))
  const failing: Store = { ...real, saveTestRecord: async () => { throw new Error('quota') } }
  const user = userEvent.setup()
  render(<App context={makeTestContext(failing, { loadGrade: async () => tinyFixture, gradeMap, rng: seededRng(3) })} />)
  await settled()
  await startTest(user)
  for (let i = 0; i < 3; i++) await answerCorrectly(user, tinyFixture)
  expect(await screen.findByText('30てん / 30てん')).toBeInTheDocument()
  expect(await screen.findByText('きろくを のこせなかったよ')).toBeInTheDocument()
})

test('counts the last answer before raising maxLearned', async () => {
  window.location.hash = '#/'
  const real = await withMonster(await openStore('test-growth-' + Math.random()))
  for (const ex of tinyFixture.examples) await real.recordAnswer(questionId(ex.id, 'write'), ex.char, 'write', true, Date.now())
  const raised: number[] = []
  const slow: Store = {
    ...real,
    recordAnswer: (...args) => new Promise((resolve) => setTimeout(() => resolve(real.recordAnswer(...args)), 50)),
    raiseMaxLearned: (n) => {
      raised.push(n)
      return real.raiseMaxLearned(n)
    },
  }
  const user = userEvent.setup()
  render(<App context={makeTestContext(slow, { loadGrade: async () => tinyFixture, gradeMap, rng: seededRng(3) })} />)
  await settled()
  await startTest(user)
  for (let i = 0; i < 3; i++) await answerCorrectly(user, tinyFixture)
  expect(await screen.findByText('30てん / 30てん')).toBeInTheDocument()
  await waitFor(() => expect(raised).toEqual([3]))
})

test('記録画面に保存済みの記録が出る / 無ければメッセージ', async () => {
  const { store: s, user } = await setup()
  await user.click(screen.getByRole('link', { name: 'きろく' }))
  expect(await screen.findByText('まだ きろくが ないよ')).toBeInTheDocument()
  await s.saveTestRecord({ at: new Date(2026, 11, 3, 9, 5).getTime(), grade: 1, type: 'read', score: 70, max: 100, items: [] })
  await user.click(screen.getByRole('link', { name: 'ホームへ' }))
  await user.click(screen.getByRole('link', { name: 'きろく' }))
  expect(await screen.findByText('12/3 09:05')).toBeInTheDocument()
  expect(screen.getByText('1ねん')).toBeInTheDocument()
  expect(screen.getByText('よみ')).toBeInTheDocument()
  expect(screen.getByText('70/100てん')).toBeInTheDocument()
})

test('きろくが のこせない環境ではホームに注意が出る', async () => {
  window.location.hash = '#/'
  const real = await withMonster(await openStore('test-unavail-' + Math.random()))
  render(<App context={makeTestContext({ ...real, available: false }, { gradeMap })} />)
  await settled()
  expect(screen.getByText('この ブラウザでは きろくが のこせません')).toBeInTheDocument()
})
