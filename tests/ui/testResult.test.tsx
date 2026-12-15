import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, test } from 'vitest'
import type { SessionState } from '../../src/core/testSession'
import { AppContext } from '../../src/ui/AppContext'
import TestResult from '../../src/ui/screens/TestResult'
import { makeStoreWithMonster } from './testContext'
import { makeTestContext, settled } from './testContext'

const enemy = { src: 'art/enemies/g1-01.svg', name: 'てきA' }

function stateWith(correct: number): SessionState {
  const questions = Array.from({ length: 10 }, (_, i) => ({
    questionId: `q${i}`,
    example: { id: `e${i}`, char: '一', segments: [], targetReading: 'いち' },
    choices: [],
  })) as unknown as SessionState['questions']
  return {
    questions,
    index: 9,
    phase: 'finished',
    answers: questions.map((q, i) => ({ questionId: q.questionId, char: '一', given: 'x', correct: i < correct })),
  }
}

async function show(correct: number, growth: { before: number; after: number } | null) {
  const store = await makeStoreWithMonster()
  render(
    <AppContext.Provider value={makeTestContext(store)}>
      <MemoryRouter>
        <TestResult state={stateWith(correct)} enemy={enemy} growth={growth} />
      </MemoryRouter>
    </AppContext.Provider>,
  )
  await settled()
}

test('shows たおした！ with 6 correct and にげられた… with 5', async () => {
  await show(6, null)
  expect(screen.getByText('たおした！')).toBeInTheDocument()
  expect(screen.queryByText('にげられた…')).not.toBeInTheDocument()
})

test('shows にげられた… with 5 correct', async () => {
  await show(5, null)
  expect(screen.getByText('にげられた…')).toBeInTheDocument()
  expect(screen.queryByText('たおした！')).not.toBeInTheDocument()
})

test('shows the level up from before to after', async () => {
  await show(6, { before: 9, after: 10 })
  expect(screen.getByText('レベルアップ！ Lv.1 → Lv.2')).toBeInTheDocument()
})

test('shows the evolution when the stage goes up', async () => {
  await show(6, { before: 79, after: 80 })
  expect(await screen.findByText('seiryu2に しんかした！')).toBeInTheDocument()
})

test('does not show level up when nothing changed', async () => {
  await show(6, { before: 12, after: 12 })
  expect(screen.queryByText(/レベルアップ/)).not.toBeInTheDocument()
  expect(screen.queryByText(/しんかした/)).not.toBeInTheDocument()
})
