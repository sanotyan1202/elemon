import { render, screen, waitFor } from '@testing-library/react'
import { expOfLevel } from '../../src/core/growth'
import { MemoryRouter } from 'react-router-dom'
import { expect, test, vi } from 'vitest'
import { creature, type Creature } from '../../src/core/art'
import type { SessionState } from '../../src/core/testSession'
import { tallyOf } from '../../src/ui/useTestRunner'
import { AppContext } from '../../src/ui/AppContext'
import TestResult, { type TestReport } from '../../src/ui/screens/TestResult'
import { artFixture, makeStoreWithMonster } from './testContext'
import { makeTestContext, settled } from './testContext'

const enemy = { src: 'art/enemies/g1-01.svg', name: 'てきA' }

function stateWith(correct: number, total = 10, answered = total): SessionState {
  const questions = Array.from({ length: total }, (_, i) => ({
    questionId: `q${i}`,
    example: { id: `e${i}`, char: '一', segments: [], targetReading: 'いち' },
    choices: [],
  })) as unknown as SessionState['questions']
  return {
    questions,
    index: answered - 1,
    phase: 'finished',
    answers: questions.slice(0, answered).map((q, i) => ({ questionId: q.questionId, char: '一', given: 'x', correct: i < correct })),
    maxMisses: null,
    knockedOut: answered < total,
    damage: answered - correct,
    heals: 0,
    practiceOnMiss: false,
    battle: null,
  }
}

async function show(
  correct: number,
  hits: number,
  report: TestReport | null = null,
  companionId: string | Creature = 'seiryu',
  exp = 0,
  answered = 10,
) {
  const c = typeof companionId === 'string' ? creature(artFixture, companionId)! : companionId
  const store = await makeStoreWithMonster()
  const state = stateWith(correct, 10, answered)
  render(
    <AppContext.Provider value={makeTestContext(store)}>
      <MemoryRouter>
        <TestResult
          state={state}
          tally={tallyOf(state)}
          companion={{ creature: c, exp }}
          enemy={enemy}
          hits={hits}
          report={report}
        />
      </MemoryRouter>
    </AppContext.Provider>,
  )
  await settled()
}

const cleared = (expBefore: number, expAfter: number): TestReport => ({
  kind: 'stage',
  clearedNow: true,
  growth: { expBefore, expAfter },
  catch: null,
})

test('shows たおした！ with 6 correct and にげられた… with 5', async () => {
  await show(6, 6)
  expect(screen.getByText('たおした！')).toBeInTheDocument()
  expect(screen.queryByText('にげられた…')).not.toBeInTheDocument()
})

test('shows にげられた… with 5 correct', async () => {
  await show(5, 6)
  expect(screen.getByText('にげられた…')).toBeInTheDocument()
  expect(screen.queryByText('たおした！')).not.toBeInTheDocument()
})

test('needs as many correct answers as hits', async () => {
  await show(9, 10)
  expect(screen.getByText('にげられた…')).toBeInTheDocument()
})

test('shows the level up from exp before to after', async () => {
  await show(10, 10, cleared(65, 165))
  expect(screen.getByText('ステージクリア！')).toBeInTheDocument()
  expect(screen.getByText('＋100 けいけんち')).toBeInTheDocument()
  expect(screen.getByText('レベルアップ！ Lv.1 → Lv.2')).toBeInTheDocument()
})

test('shows the evolution when the exp crosses the next stage', async () => {
  await show(10, 10, cleared(expOfLevel(10) - 50, expOfLevel(10) + 50))
  // 進化は バーが のびきってから
  expect(await screen.findByText('seiryuが しんかした！', undefined, { timeout: 4000 })).toBeInTheDocument()
}, 10000)

test('a caught monster evolves at its own levels and faces right', async () => {
  await show(10, 10, cleared(expOfLevel(25) - 50, expOfLevel(25) + 50), 'g1-01', expOfLevel(25) - 50)
  // 捕まえた子は Lv.25 で3段階目
  expect(await screen.findByText('enemy1が しんかした！', undefined, { timeout: 4000 })).toBeInTheDocument()
  expect(document.querySelector('.evolve__new img')).toHaveAttribute('src', 'art/enemies/g1-01-3.svg')
  expect(document.querySelector('.evolve__new img')).toHaveClass('flip')
  expect(document.querySelector('.ending__player img')).toHaveAttribute('src', 'art/enemies/g1-01-2.svg')
}, 10000)

test('evolution follows the creature own evolveAt, not the default Lv.10', async () => {
  const own = { ...creature(artFixture, 'g1-01')!, evolveAt: [14, 30] }
  // バーを すぐ のびきらせる（へらす うごき）
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }))
  try {
    // Lv.10 を こえても しんかしない（レベルアップは する）
    await show(10, 10, cleared(expOfLevel(10) - 50, expOfLevel(10) + 50), own, expOfLevel(10) - 50)
    expect(await screen.findByText('レベルアップ！ Lv.9 → Lv.10')).toBeInTheDocument()
    await settled()
    expect(screen.queryByText(/しんかした/)).not.toBeInTheDocument()
  } finally {
    vi.unstubAllGlobals()
  }
}, 10000)

test('crossing the creature own level shows the evolution', async () => {
  const own = { ...creature(artFixture, 'g1-01')!, evolveAt: [14, 30] }
  await show(10, 10, cleared(expOfLevel(14) - 50, expOfLevel(14) + 50), own, expOfLevel(14) - 50)
  expect(await screen.findByText('enemy1が しんかした！', undefined, { timeout: 4000 })).toBeInTheDocument()
  expect(document.querySelector('.evolve__new img')).toHaveAttribute('src', 'art/enemies/g1-01-2.svg')
}, 10000)

test('the evolution scene tells what changed (evolveNotes of the new form)', async () => {
  const own = { ...creature(artFixture, 'g1-01')!, evolveAt: [14, 30], evolveNotes: ['つのが はえた！', 'つばさが はえた！'] }
  await show(10, 10, cleared(expOfLevel(14) - 50, expOfLevel(14) + 50), own, expOfLevel(14) - 50)
  expect(await screen.findByText('enemy1が しんかした！', undefined, { timeout: 4000 })).toBeInTheDocument()
  expect(screen.getByText('しんか！ つのが はえた！')).toHaveClass('evolve__note')
  expect(screen.queryByText(/つばさが はえた/)).not.toBeInTheDocument()
}, 10000)

test('no note line when the creature has no evolveNotes', async () => {
  const own = { ...creature(artFixture, 'g1-01')!, evolveAt: [14, 30] }
  delete (own as Creature).evolveNotes
  await show(10, 10, cleared(expOfLevel(14) - 50, expOfLevel(14) + 50), own, expOfLevel(14) - 50)
  expect(await screen.findByText('enemy1が しんかした！', undefined, { timeout: 4000 })).toBeInTheDocument()
  expect(document.querySelector('.evolve__note')).toBeNull()
}, 10000)

test('does not show the stage clear when not cleared now', async () => {
  await show(10, 10, { kind: 'stage', clearedNow: false, growth: { expBefore: 0, expAfter: 50 }, catch: null })
  expect(screen.queryByText('ステージクリア！')).not.toBeInTheDocument()
  expect(screen.queryByText(/しんかした/)).not.toBeInTheDocument()
  expect(screen.getByText('＋50 けいけんち')).toBeInTheDocument()
  expect(screen.queryByText(/つぎは/)).not.toBeInTheDocument()
})

test('the exp bar sits right under the top scene, above the score; the buttons stay above the clear box', async () => {
  await show(10, 10, cleared(expOfLevel(10) - 50, expOfLevel(10) + 50))
  const order = ['.ending', '.exp-bar', '.score', '.menu', '.stage-clear'].map((s) => document.querySelector(s))
  order.forEach((el) => expect(el).not.toBeNull())
  for (let i = 1; i < order.length; i++) {
    expect(order[i - 1]!.compareDocumentPosition(order[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  }
  // 進化は バーのあと
  expect(document.querySelector('.evolve')).toBeNull()
  expect(screen.getByRole('link', { name: 'ホームへ' })).toBeInTheDocument()
})

test('the bar animates from the old exp; reduced motion jumps to the end', async () => {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }))
  try {
    await show(10, 10, cleared(65, 165))
    expect(screen.getByText('Lv.2')).toBeInTheDocument()
    expect(screen.getByText('つぎの レベルまで あと 10 けいけんち')).toBeInTheDocument()
    expect(document.querySelector('.exp-gain b')?.textContent).toBe('100')
    expect(screen.getByText('レベルアップ！ Lv.1 → Lv.2')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'ホームへ' })).toBeInTheDocument()
  } finally {
    vi.unstubAllGlobals()
  }
})

test('the bar starts from the old exp and ends at the new one', async () => {
  await show(10, 10, cleared(65, 165))
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '87')
  await waitFor(() => expect(screen.getByText('つぎの レベルまで あと 10 けいけんち')).toBeInTheDocument(), { timeout: 4000 })
}, 10000)

test('the befriending happens inside the top scene, above the buttons', async () => {
  const report: TestReport = {
    kind: 'stage',
    clearedNow: false,
      growth: { expBefore: 0, expAfter: 10 },
    catch: { success: true, first: true, count: 1, bonus: 0, variant: null },
  }
  await show(10, 10, report)
  const friend = await waitFor(() => {
    const el = document.querySelector('.ending .friend')
    expect(el).not.toBeNull()
    return el!
  }, { timeout: 3000 })
  expect(friend.compareDocumentPosition(document.querySelector('.menu')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(document.querySelector('.ending')).toHaveClass('ending--friend')
  // ハートの あいだは 文を 出さない（「…なかまに なりたそうに こちらを みている…」は なくした）
  expect(document.querySelector('.ending .friend__text')).toBeNull()
  expect(screen.queryByText(/なりたそうに/)).not.toBeInTheDocument()
  expect(await screen.findByText('ずかんに とうろく！', undefined, { timeout: 5000 })).toBeInTheDocument()
  expect(document.querySelector('.catch-summary')?.textContent).toBe('てきAが なかまに なった！')
}, 10000)

test('a KO shows やられた… with only the answered questions and no clear or befriending', async () => {
  // 4問め まで答えて たおれた（2問 正解）
  const report: TestReport = {
    kind: 'stage',
    clearedNow: false,
      growth: { expBefore: 0, expAfter: 10 },
    catch: { success: true, first: true, count: 1, bonus: 0, variant: null },
  }
  await show(2, 10, report, 'seiryu', 0, 4)
  expect(screen.getByText('やられた…')).toBeInTheDocument()
  expect(document.querySelector('.ending')).toHaveClass('ending--ko')
  expect(screen.queryByText(/たおした！|にげられた…|クリア！/)).not.toBeInTheDocument()
  expect(screen.getByText('＋10 けいけんち')).toBeInTheDocument()
  expect(document.querySelectorAll('.result-list li')).toHaveLength(4)
  expect(screen.getByText('せいかい 2もん / 4もん')).toBeInTheDocument()
  await new Promise((r) => setTimeout(r, 2200))
  expect(document.querySelector('.friend')).toBeNull()
  expect(screen.queryByText(/なかまに/)).not.toBeInTheDocument()
}, 10000)

test('when the enemy does not join, the top scene just says クリア！', async () => {
  await show(10, 10, { kind: 'stage', clearedNow: false, growth: null, catch: { success: false, first: false, count: 0, bonus: 0, variant: null } })
  expect(screen.getByText('クリア！')).toBeInTheDocument()
  expect(screen.queryByText('たおした！')).not.toBeInTheDocument()
  expect(document.querySelector('.friend')).toBeNull()
})
