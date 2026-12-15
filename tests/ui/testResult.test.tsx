import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, test } from 'vitest'
import type { SessionState } from '../../src/core/testSession'
import { AppContext } from '../../src/ui/AppContext'
import TestResult, { type StageReport } from '../../src/ui/screens/TestResult'
import { makeStoreWithMonster } from './testContext'
import { makeTestContext, settled } from './testContext'

const enemy = { src: 'art/enemies/g1-01.svg', name: 'てきA' }

function stateWith(correct: number, total = 10): SessionState {
  const questions = Array.from({ length: total }, (_, i) => ({
    questionId: `q${i}`,
    example: { id: `e${i}`, char: '一', segments: [], targetReading: 'いち' },
    choices: [],
  })) as unknown as SessionState['questions']
  return {
    questions,
    index: total - 1,
    phase: 'finished',
    answers: questions.map((q, i) => ({ questionId: q.questionId, char: '一', given: 'x', correct: i < correct })),
  }
}

async function show(correct: number, hits: number, stage: StageReport | null = null) {
  const store = await makeStoreWithMonster()
  render(
    <AppContext.Provider value={makeTestContext(store)}>
      <MemoryRouter>
        <TestResult state={stateWith(correct)} enemy={enemy} hits={hits} stage={stage} />
      </MemoryRouter>
    </AppContext.Provider>,
  )
  await settled()
}

const cleared = (expBefore: number, expAfter: number): StageReport => ({
  kind: 'stage',
  id: 'g1-01',
  clearedNow: true,
  expBefore,
  expAfter,
  missing: null,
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
  await show(10, 10, cleared(90, 190))
  expect(screen.getByText('ステージクリア！')).toBeInTheDocument()
  expect(screen.getByText('＋100 けいけんち')).toBeInTheDocument()
  expect(screen.getByText('レベルアップ！ Lv.1 → Lv.2')).toBeInTheDocument()
})

test('shows the evolution when the exp crosses the next stage', async () => {
  await show(10, 10, cleared(1250, 1350))
  expect(await screen.findByText('seiryu2に しんかした！')).toBeInTheDocument()
})

test('does not show level up when not cleared now', async () => {
  await show(10, 10, { kind: 'stage', id: 'g1-01', clearedNow: false, expBefore: 0, expAfter: 0, missing: 'write' })
  expect(screen.queryByText(/レベルアップ/)).not.toBeInTheDocument()
  expect(screen.queryByText(/しんかした/)).not.toBeInTheDocument()
  expect(screen.getByText('つぎは かきテストで 100てんを とろう')).toBeInTheDocument()
})
