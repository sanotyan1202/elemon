import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import App from '../../src/App'
import { seededRng } from '../../src/core/random'
import type { StrokeSet } from '../../src/core/strokes'
import { questionId, type GradeData } from '../../src/core/types'
import { openStore } from '../../src/storage/db'
import { grade1Fixture } from '../fixtures'
import { clearPractice, goWithCompanion, makeTestContext, settled, strokeFixture, withMonster } from './testContext'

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
  // ステージ1（一〜五）の かきテスト
  window.location.hash = '#/stages/g1-01/write'
  const store = await clearPractice(await withMonster(await openStore('test-writing-' + n++ + '-' + Math.random())))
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

/** Lv.1 どうしで 敵を たおすのに 要る せいかい */
const HITS = 10

test('毎問 手本どおり書くと 敵を たおして type write の記録が1件', async () => {
  const { store, user } = await setup()
  await startTest(user)
  expect(screen.getByText('（ ）の かんじを かこう')).toBeInTheDocument()
  for (let i = 0; i < HITS; i++) await answerCorrectly(user)
  expect(await screen.findByText('せいかい 10もん / 10もん')).toBeInTheDocument()
  const records = await store.listTestRecords()
  expect(records).toHaveLength(1)
  expect(records[0]).toMatchObject({ score: 10, max: 10, grade: 1, type: 'write' })
})

/** 1画より 多い字に なるまで 正しく 書いて すすむ */
async function skipToMultiStroke(user: ReturnType<typeof userEvent.setup>) {
  while (strokeFixture[currentExample().char].pts.length < 2) await answerCorrectly(user)
}

test('the right shape in the wrong stroke order is ✕ with かきじゅんが ちがうよ and numbered strokes', async () => {
  const { store, user } = await setup()
  await startTest(user)
  await skipToMultiStroke(user)
  const ex = currentExample()
  const model = strokeFixture[ex.char]
  // 書く順を 逆に（形は 手本どおり）
  ;[...model.pts].reverse().forEach((s) => drawStroke(s))
  await user.click(screen.getByRole('button', { name: 'こたえあわせ' }))
  expect(screen.getByText('✕ ざんねん')).toBeInTheDocument()
  expect(screen.getByText('かきじゅんが ちがうよ')).toBeInTheDocument()
  expect(screen.getByText('かきじゅん')).toBeInTheDocument()
  // 手本と 書いた字の 両方に 番号
  expect(document.querySelectorAll('.stroke-num')).toHaveLength(model.pts.length * 2)
  const id = questionId(ex.id, 'write')
  expect((await store.getStats([id])).get(id)?.wrong).toBe(1)
})

test('a stroke written backwards is ✕ (direction)', async () => {
  const { user } = await setup()
  await startTest(user)
  const model = strokeFixture[currentExample().char]
  model.pts.forEach((s, i) => drawStroke(i === 0 ? [...s].reverse() : s))
  await user.click(screen.getByRole('button', { name: 'こたえあわせ' }))
  expect(screen.getByText('かきじゅんが ちがうよ')).toBeInTheDocument()
  expect(screen.getByText('あかい せんの むきが ぎゃくだよ')).toBeInTheDocument()
})

/** なぞり練習: 手本の 画を じゅんに なぞる（mistake なら はじめに 1本 まちがえる） */
function trace(char: string, mistake = false) {
  if (mistake) drawStroke([[0.05, 0.95], [0.1, 0.9]])
  strokeFixture[char].pts.forEach((s) => drawStroke(s))
}

async function missOnce(user: ReturnType<typeof userEvent.setup>) {
  const ex = currentExample()
  drawStroke([[0.2, 0.2], [0.8, 0.8]])
  drawStroke([[0.8, 0.2], [0.2, 0.8]])
  drawStroke([[0.5, 0.1], [0.5, 0.9]])
  drawStroke([[0.1, 0.5], [0.9, 0.5]])
  drawStroke([[0.1, 0.1], [0.9, 0.1]])
  drawStroke([[0.1, 0.9], [0.9, 0.9]])
  await user.click(screen.getByRole('button', { name: 'こたえあわせ' }))
  await user.click(await screen.findByRole('button', { name: 'つぎへ' }))
  return ex
}

test('after a wrong answer the kanji is traced; a clean trace heals half a hit (not counted as an answer)', async () => {
  const { store, user } = await setup()
  await startTest(user)
  const ex = await missOnce(user)
  expect(screen.getByText('75/100')).toBeInTheDocument()
  // 回復は 敵の こうげき（25）の 半分
  expect(screen.getByText(/を なぞって かいふく！（まちがえずに なぞると HP \+13）/)).toBeInTheDocument()
  expect(document.querySelector('.heal-practice__char')?.textContent).toBe(ex.char)
  trace(ex.char)
  expect(await screen.findByText('かいふく！ HP +13')).toBeInTheDocument()
  // 少し 見せてから つぎの 問題へ。HP が 半分 もどる（100 × (1 − 0.5 ÷ 4) = 88）
  expect(await screen.findByText('2 もんめ', undefined, { timeout: 3000 })).toBeInTheDocument()
  expect(document.querySelector('.battle__side--player .battle__hpnum')?.textContent).toBe('88/100')
  expect(document.querySelector('.battle__heal-num')?.textContent).toBe('+13')
  expect(document.querySelector('.battle__heal')).not.toBeNull()
  // 練習は 答えに 数えない
  const id = questionId(ex.id, 'write')
  const stat = (await store.getStats([id])).get(id)
  expect(stat).toMatchObject({ wrong: 1, right: 0 })
})

test('a trace with a mistake does not heal', async () => {
  const { user } = await setup()
  await startTest(user)
  const ex = await missOnce(user)
  trace(ex.char, true)
  expect(await screen.findByText('おしい！ かいふく できなかった')).toBeInTheDocument()
  expect(await screen.findByText('2 もんめ', undefined, { timeout: 3000 })).toBeInTheDocument()
  expect(screen.getByText('75/100')).toBeInTheDocument()
  expect(document.querySelector('.battle__heal')).toBeNull()
})

test('the knock-out answer skips the practice', async () => {
  const { user } = await setup()
  await startTest(user)
  // 4 回 まちがえると やられる（練習は まちがえて 回復しない）
  for (let i = 0; i < 3; i++) {
    const ex = await missOnce(user)
    trace(ex.char, true)
    await screen.findByText(`${i + 2} もんめ`, undefined, { timeout: 3000 })
  }
  drawStroke([[0.2, 0.2], [0.8, 0.8]])
  drawStroke([[0.8, 0.2], [0.2, 0.8]])
  drawStroke([[0.5, 0.1], [0.5, 0.9]])
  drawStroke([[0.1, 0.5], [0.9, 0.5]])
  drawStroke([[0.1, 0.1], [0.9, 0.1]])
  drawStroke([[0.1, 0.9], [0.9, 0.9]])
  await user.click(screen.getByRole('button', { name: 'こたえあわせ' }))
  expect(screen.getByText('やられた…')).toBeInTheDocument()
  expect(screen.queryByText(/なぞって かいふく/)).not.toBeInTheDocument()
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
  for (let i = 0; i < HITS; i++) {
    seen.push(currentExample().char)
    await answerCorrectly(user)
  }
  expect(seen).not.toContain('一')
  expect(await screen.findByText('せいかい 10もん / 10もん')).toBeInTheDocument()
})

test('WritingTest shows the battle above the sentence', async () => {
  const { user } = await setup()
  await startTest(user)
  await screen.findByRole('meter', { name: 'てきの たいりょく' })
  const battle = document.querySelector('.battle')!
  const sentence = document.querySelector('.sentence-blank')!
  expect(battle).not.toBeNull()
  expect(battle.compareDocumentPosition(sentence) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(screen.getByRole('meter', { name: 'てきの たいりょく' })).toHaveAttribute('aria-valuenow', '100')
})
