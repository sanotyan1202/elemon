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
  forms: [1, 2, 3, 4, 5].map((n) => `monsters/${sp}-${n}.svg`),
})
const art = parseArtManifest({
  creatures: [
    starter('seiryu'),
    starter('byakko'),
    starter('suzaku'),
    { id: 'g1-01', name: 'enemy1', kind: 'enemy', grade: 1, forms: ['enemies/g1-01.svg', 'enemies/g1-01-2.svg', 'enemies/g1-01-3.svg'] },
    { id: 'g1-boss', name: 'おにおやぶん', kind: 'boss', grade: 1, forms: ['bosses/g1.svg', 'bosses/g1-2.svg', 'bosses/g1-3.svg'] },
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

async function open(store: Store, hash = '#/stages/g1-boss/boss') {
  window.location.hash = hash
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
        rng: seededRng(7),
        sound,
        art,
      })}
    />,
  )
  await settled()
  return { played, bgm, user: userEvent.setup() }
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
async function answer(user: ReturnType<typeof userEvent.setup>, correct: boolean): Promise<'read' | 'write'> {
  const char = targetChar()
  if (document.querySelector('.choices')) {
    const reading = grade1Fixture.examples.find((e) => e.char === char)!.targetReading
    const btn = correct
      ? screen.getByRole('button', { name: reading })
      : screen.getAllByRole('button').find((b) => b.className.includes('choice') && b.textContent !== reading)!
    await user.click(btn)
    await user.click(await screen.findByRole('button', { name: 'つぎへ' }))
    return 'read'
  }
  const pts = correct ? strokeFixture[char].pts : [[[0.1, 0.9], [0.9, 0.1]] as const]
  pts.forEach((s) => drawStroke(s))
  await user.click(screen.getByRole('button', { name: 'こたえあわせ' }))
  await user.click(await screen.findByRole('button', { name: 'つぎへ' }))
  return 'write'
}

test('boss test mixes reading and writing questions and clears only with all correct', async () => {
  const store = await readyStore()
  expect((await store.getMonster())?.exp).toBe(200)
  const { user, played, bgm } = await open(store)
  await goWithCompanion(user)
  expect(await screen.findByText('1 / 10 もんめ')).toBeInTheDocument()
  expect(bgm).toContain('boss')
  // 敵はボス（大きめ）
  expect(await screen.findByRole('meter')).toHaveAttribute('aria-valuenow', '100')
  expect(document.querySelector('.battle--boss .battle__side--enemy .battle__name')?.textContent).toBe('おにおやぶん')

  const asked: Record<string, 'read' | 'write'> = {}
  for (let i = 0; i < 10; i++) {
    const char = targetChar()
    asked[char] = await answer(user, true)
    if (i === 0) expect(screen.getByRole('meter')).toHaveAttribute('aria-valuenow', '90')
  }
  // まちがえたほうの種類で出る
  READ_WRONG.forEach((c) => expect(asked[c], c).toBe('read'))
  WRITE_WRONG.forEach((c) => expect(asked[c], c).toBe('write'))

  expect(await screen.findByText('たおした！')).toBeInTheDocument()
  expect(await screen.findByText('ボス クリア！')).toBeInTheDocument()
  expect(screen.getByText('＋300 けいけんち')).toBeInTheDocument()
  expect(screen.getByText('レベルアップ！ Lv.3 → Lv.6')).toBeInTheDocument()
  expect(screen.getByRole('progressbar')).toBeInTheDocument()
  await waitFor(() => expect(played).toContain('stageClear'))
  expect((await store.getMonster())?.exp).toBe(500)
  const p = (await store.getStageProgress(['g1-boss'])).get('g1-boss')
  expect(p).toMatchObject({ bossBest: 10 })
  expect(p?.clearedAt).not.toBeNull()
  const records = await store.listTestRecords()
  expect(records[0]).toMatchObject({ kind: 'boss', stageId: 'g1-boss', grade: 1, score: 100, max: 100 })
  expect(records[0].items).toHaveLength(10)
  // 答えはそれぞれの種類で苦手度に記録する
  const stats = await store.allStats()
  expect(stats.find((s) => s.char === '六' && s.type === 'write')?.right).toBe(1)
  expect(stats.find((s) => s.char === '一' && s.type === 'read')?.right).toBe(1)
  expect(screen.getByRole('link', { name: 'ステージへ' })).toHaveAttribute('href', '#/stages/g1-boss')
})

test('the boss runs away with one wrong answer and only the exp for correct answers is given', async () => {
  const store = await readyStore()
  const { user } = await open(store)
  await goWithCompanion(user)
  await screen.findByText('1 / 10 もんめ')
  for (let i = 0; i < 10; i++) await answer(user, i !== 4)
  expect(await screen.findByText('にげられた…')).toBeInTheDocument()
  expect(screen.getByText('90てん / 100てん')).toBeInTheDocument()
  await new Promise((r) => setTimeout(r, 50))
  expect(screen.queryByText('ボス クリア！')).not.toBeInTheDocument()
  // 9問 × 5
  expect((await store.getMonster())?.exp).toBe(245)
  expect((await store.getStageProgress(['g1-boss'])).get('g1-boss')).toMatchObject({ bossBest: 9, clearedAt: null })

  await user.click(screen.getByRole('button', { name: 'もういちど' }))
  await goWithCompanion(user)
  expect(await screen.findByText('1 / 10 もんめ')).toBeInTheDocument()
})

test('the boss is locked until every stage of the grade is cleared', async () => {
  const store = await withMonster(await openStore('test-boss-locked-' + Math.random()))
  await store.recordStageTest('g1-01', 'read', 100, 1)
  await store.recordStageTest('g1-01', 'write', 100, 2)
  await open(store)
  expect(await screen.findByText(/ステージを ぜんぶ クリアすると ちょうせん できるよ（あと \d+こ）/)).toBeInTheDocument()
})

test('records show the boss test', async () => {
  const store = await withMonster(await openStore('test-boss-records-' + Math.random()))
  await store.saveTestRecord({ at: 1, grade: 1, type: 'read', score: 100, max: 100, items: [], kind: 'boss', stageId: 'g1-boss' })
  window.location.hash = '#/records'
  render(<App context={makeTestContext(store, { gradeMap })} />)
  await waitFor(() => expect(screen.getByText('1ねん ボス')).toBeInTheDocument())
})
