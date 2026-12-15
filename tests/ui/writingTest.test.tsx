import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import App from '../../src/App'
import { seededRng } from '../../src/core/random'
import type { StrokeSet } from '../../src/core/strokes'
import { questionId, type GradeData } from '../../src/core/types'
import { openStore } from '../../src/storage/db'
import { grade1Fixture } from '../fixtures'
import { goWithCompanion, makeTestContext, settled, strokeFixture, withMonster } from './testContext'

let n = 0
const gradeMap = Object.fromEntries(grade1Fixture.kanji.map((k) => [k.char, 1 as const]))

beforeEach(() => {
  window.location.hash = '#/'
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    () => ({ left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect,
  )
})
afterEach(() => vi.restoreAllMocks())

async function setup(strokes: StrokeSet = strokeFixture) {
  const store = await withMonster(await openStore('test-writing-' + n++ + '-' + Math.random()))
  render(
    <App
      context={makeTestContext(store, {
        loadGrade: async () => grade1Fixture as GradeData,
        loadStrokes: async () => strokes,
        gradeMap,
        rng: seededRng(7),
      })}
    />,
  )
  await settled()
  return { store, user: userEvent.setup() }
}

async function startTest(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('link', { name: 'がくねんテスト' }))
  await user.click(screen.getByRole('link', { name: '1ねん' }))
  await user.click(screen.getByRole('link', { name: 'かき' }))
  await goWithCompanion(user)
  await screen.findByText(/もんめ/)
}

const currentExample = () => {
  const blank = document.querySelector('.sentence-blank')!.textContent!
  return grade1Fixture.examples.find((e) => `（${e.targetReading}）` === blank)!
}

const area = () => screen.getByRole('img', { name: 'かく ところ' })
const drawStroke = (pts: readonly (readonly [number, number])[]) => {
  const at = (p: readonly [number, number]) => ({ pointerId: 1, clientX: p[0] * 100, clientY: p[1] * 100 })
  fireEvent.pointerDown(area(), at(pts[0]))
  pts.slice(1, -1).forEach((p) => fireEvent.pointerMove(area(), at(p)))
  fireEvent.pointerUp(area(), at(pts[pts.length - 1]))
}
const drawModel = (char: string) => strokeFixture[char].pts.forEach((s) => drawStroke(s))

async function answerCorrectly(user: ReturnType<typeof userEvent.setup>) {
  drawModel(currentExample().char)
  await user.click(screen.getByRole('button', { name: 'こたえあわせ' }))
  await user.click(await screen.findByRole('button', { name: 'つぎへ' }))
}

test('毎問 手本どおり書くと 100てん で type write の記録が1件', async () => {
  const { store, user } = await setup()
  await startTest(user)
  expect(screen.getByText('（ ）の かんじを かこう')).toBeInTheDocument()
  for (let i = 0; i < 10; i++) await answerCorrectly(user)
  expect(await screen.findByText(/100てん \/ 100てん/)).toBeInTheDocument()
  const records = await store.listTestRecords()
  expect(records).toHaveLength(1)
  expect(records[0]).toMatchObject({ score: 100, max: 100, grade: 1, type: 'write' })
})

test('画数が違うと ✕ と かくすうが ちがうよ、stat は write で wrong 1', async () => {
  const { store, user } = await setup()
  await startTest(user)
  const ex = currentExample()
  drawModel(ex.char)
  drawStroke([[0.2, 0.2], [0.8, 0.8]]) // 1画多い
  await user.click(screen.getByRole('button', { name: 'こたえあわせ' }))
  expect(screen.getByText('✕ ざんねん')).toBeInTheDocument()
  expect(screen.queryByRole('img', { name: 'かく ところ' })).toBeNull()
  expect(screen.getByText(`かくすうが ちがうよ（てほんは ${strokeFixture[ex.char].pts.length}かく）`)).toBeInTheDocument()
  expect(screen.getByText('せいかいは')).toBeInTheDocument()
  const id = questionId(ex.id, 'write')
  expect((await store.getStats([id])).get(id)?.wrong).toBe(1)
})

test('正解すると 〇 せいかい！ が出る', async () => {
  const { user } = await setup()
  await startTest(user)
  drawModel(currentExample().char)
  await user.click(screen.getByRole('button', { name: 'こたえあわせ' }))
  expect(screen.getByText('〇 せいかい！')).toBeInTheDocument()
  expect(screen.queryByRole('img', { name: 'かく ところ' })).toBeNull()
  expect(screen.getByRole('img', { name: 'かいた じ' })).toBeInTheDocument()
  expect(screen.getByRole('img', { name: 'おてほん' })).toBeInTheDocument()
})

test('線データに無い字は出題されない', async () => {
  const { 一: _omit, ...rest } = strokeFixture
  const { user } = await setup(rest)
  await startTest(user)
  const seen: string[] = []
  for (let i = 0; i < 9; i++) {
    seen.push(currentExample().char)
    await answerCorrectly(user)
  }
  expect(seen).not.toContain('一')
  expect(await screen.findByText(/90てん \/ 90てん/)).toBeInTheDocument()
})

test('WritingTest shows the battle above the sentence', async () => {
  const { user } = await setup()
  await startTest(user)
  await screen.findByRole('meter')
  const battle = document.querySelector('.battle')!
  const sentence = document.querySelector('.sentence-blank')!
  expect(battle).not.toBeNull()
  expect(battle.compareDocumentPosition(sentence) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(screen.getByRole('meter')).toHaveAttribute('aria-valuenow', '100')
})

test('TestTypeSelect の かき は /test/1/write へのリンク', async () => {
  const { user } = await setup()
  await user.click(screen.getByRole('link', { name: 'がくねんテスト' }))
  await user.click(screen.getByRole('link', { name: '1ねん' }))
  expect(screen.getByRole('link', { name: 'かき' })).toHaveAttribute('href', '#/test/1/write')
})
