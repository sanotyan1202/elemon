import { fireEvent, render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { Se, SoundEngine } from '../../src/audio/sound'
import { openStore, type Store } from '../../src/storage/db'
import { AppContext } from '../../src/ui/AppContext'
import StagePractice from '../../src/ui/screens/StagePractice'
import type { TracePadProps } from '../../src/ui/TracePad'
import { makeTestContext, settled, withMonster } from './testContext'

/** TracePad のかわり。押したボタンのとおりに onDone を呼ぶ。 */
function FakePad({ onDone }: TracePadProps) {
  return (
    <div>
      <button type="button" onClick={() => onDone({ mistakes: 0, assisted: false })}>pad-ok</button>
      <button type="button" onClick={() => onDone({ mistakes: 2, assisted: false })}>pad-miss</button>
      <button type="button" onClick={() => onDone({ mistakes: 0, assisted: true })}>pad-assisted</button>
    </div>
  )
}

const newStore = async (): Promise<Store> => withMonster(await openStore('test-practice-' + Math.random()))

function open(store: Store, id = 'g1-02') {
  const played: Se[] = []
  const sound: SoundEngine = {
    unlock() {},
    playBgm() {},
    playSe: (s) => played.push(s),
    apply() {},
    setPaused() {},
  }
  render(
    <AppContext.Provider value={makeTestContext(store, { sound })}>
      <MemoryRouter initialEntries={[`/stages/${id}/practice`]}>
        <Routes>
          <Route path="/stages/:id/practice" element={<StagePractice Pad={FakePad} />} />
          <Route path="/stages/:id" element={<p>stage-detail</p>} />
        </Routes>
      </MemoryRouter>
    </AppContext.Provider>,
  )
  return played
}

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))

test('practices the ten kanji of the stage in order', async () => {
  const played = open(await newStore())
  for (const [i, c] of ['六', '七', '八', '九', '十'].entries()) {
    expect(await screen.findByLabelText(`かんじ ${c}`)).toBeInTheDocument()
    expect(screen.getByText(`${i + 1} / 5 もじめ`)).toBeInTheDocument()
    if (c === '六') {
      expect(screen.getByText(/^ろく/)).toBeInTheDocument()
      expect(screen.getByText(/にんでいく/)).toBeInTheDocument()
    }
    expect(screen.queryByRole('button', { name: /つぎへ|けっかへ/ })).not.toBeInTheDocument()
    press('pad-ok')
    expect(played).toContain('powerUp')
    press(i === 4 ? 'けっかへ' : 'つぎへ')
  }
  expect(await screen.findByText(/5もじ中 5もじ せいこう！/)).toBeInTheDocument()
})

test('shows the current companion, not the starter', async () => {
  const store = await newStore()
  await store.catchCreature('g1-01', 0, 1)
  await store.setCompanion('g1-01')
  open(store)
  await screen.findByLabelText('かんじ 六')
  expect(screen.getByRole('img', { name: 'enemy1' })).toBeInTheDocument()
  expect(screen.queryByRole('img', { name: 'seiryu' })).not.toBeInTheDocument()
})

test('counts a kanji as success only without mistakes', async () => {
  open(await newStore())
  await settled()
  expect(await screen.findByText('せいこう 0')).toBeInTheDocument()
  press('pad-ok')
  expect(screen.getByText('せいこう 1')).toBeInTheDocument()
  press('つぎへ')
  press('pad-miss')
  expect(screen.getByText('せいこう 1')).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('おしい')
  press('つぎへ')
  press('pad-assisted')
  expect(screen.getByText('せいこう 1')).toBeInTheDocument()
})

test('shows the success count with the tier effect at the end and records the best', async () => {
  const store = await newStore()
  const played = open(store)
  await settled()
  for (let i = 0; i < 5; i++) {
    await screen.findByText(`${i + 1} / 5 もじめ`)
    press(i === 2 ? 'pad-miss' : 'pad-ok')
    press(i === 4 ? 'けっかへ' : 'つぎへ')
  }
  expect(await screen.findByText('5もじ中 4もじ せいこう！')).toBeInTheDocument()
  expect(played).toContain('practiceResult3')
  expect(document.querySelector('.powerup')).toHaveAttribute('data-level', '3')
  expect((await store.getStageProgress(['g1-02'])).get('g1-02')?.bestPractice).toBe(4)
  expect(screen.getByRole('link', { name: 'ステージへ' })).toHaveAttribute('href', '/stages/g1-02')

  // もういちど: 最初の字から。さいこうは下がらない
  press('もういちど')
  expect(await screen.findByLabelText('かんじ 六')).toBeInTheDocument()
  for (let i = 0; i < 5; i++) {
    press('pad-miss')
    press(i === 4 ? 'けっかへ' : 'つぎへ')
  }
  expect(await screen.findByText('5もじ中 0もじ せいこう！')).toBeInTheDocument()
  expect(played).toContain('practiceResult1')
  expect(document.querySelector('.powerup')).toHaveAttribute('data-level', '1')
  expect((await store.getStageProgress(['g1-02'])).get('g1-02')?.bestPractice).toBe(4)
})

test('goes back to the stage list for an unknown stage', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  open(await newStore(), 'nope')
  expect(screen.queryByLabelText(/かんじ/)).not.toBeInTheDocument()
})
