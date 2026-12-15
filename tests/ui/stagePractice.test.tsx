import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { Se, SoundEngine } from '../../src/audio/sound'
import { openStore, type Store } from '../../src/storage/db'
import { AppContext } from '../../src/ui/AppContext'
import StagePractice from '../../src/ui/screens/StagePractice'
import type { TracePadProps } from '../../src/ui/TracePad'
import { artFixture, clearStages, makeTestContext, settled, withMonster } from './testContext'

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

// 2つめの ステージで 練習するので、1つめは クリアずみに しておく
const newStore = async (): Promise<Store> => clearStages(await withMonster(await openStore('test-practice-' + Math.random())), 'g1-01')

function open(store: Store, id = 'g1-02', art?: typeof artFixture) {
  const played: Se[] = []
  const sound: SoundEngine = {
    unlock() {},
    playBgm() {},
    playSe: (s) => played.push(s),
    apply() {},
    setPaused() {},
  }
  render(
    <AppContext.Provider value={makeTestContext(store, art ? { sound, art } : { sound })}>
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

test('the scene background is an inline style on the training element (not a CSS variable)', async () => {
  const art = { ...artFixture, areas: { 1: { name: 'a', mapBg: 'art/bg/map-1.webp', battleBg: 'art/bg/battle-1.webp' } } } as typeof artFixture
  open(await newStore(), 'g1-02', art)
  await screen.findByLabelText('かんじ 六')
  const el = document.querySelector('.training') as HTMLElement
  expect(el.style.backgroundImage).toContain('battle-1.webp')
  expect(el.getAttribute('style')).not.toContain('--scene-bg')
})

test('each finished kanji feeds or trains the companion and shows the exp for that kanji', async () => {
  open(await newStore())
  await settled()
  await screen.findByLabelText('かんじ 六')
  expect(document.querySelector('.training__item')).toBeNull()
  press('pad-ok')
  // 1年: ceil(5 / 2) = 3
  expect(screen.getByText('＋3')).toBeInTheDocument()
  const first = document.querySelector('.training')!.getAttribute('data-action')
  expect(first).toBe('eat')
  expect(document.querySelector('.training__item')).not.toBeNull()
  press('つぎへ')
  expect(screen.queryByText('＋3')).not.toBeInTheDocument()
  press('pad-ok')
  const second = document.querySelector('.training')!.getAttribute('data-action')
  expect(['lift', 'run', 'punch']).toContain(second)
  press('つぎへ')
  press('pad-miss')
  expect(screen.getByText('がんばった！')).toBeInTheDocument()
  expect(screen.queryByText(/^＋\d+$/)).not.toBeInTheDocument()
})

test('the tracing pad has no retry button and the result offers もういちど じゅんび', async () => {
  open(await newStore())
  await settled()
  await screen.findByLabelText('かんじ 六')
  expect(screen.queryByRole('button', { name: /もういちど/ })).not.toBeInTheDocument()
  await runPractice(5)
  expect(await screen.findByRole('button', { name: 'もういちど じゅんび' })).toBeInTheDocument()
})

test('the finale feast grows with the successes', async () => {
  open(await newStore())
  await settled()
  await runPractice(4)
  await screen.findByText('5もじ中 4もじ せいこう！')
  expect(document.querySelector('.feast')).toHaveAttribute('data-tier', '3')
  expect(document.querySelectorAll('.feast__item')).toHaveLength(4)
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
  expect(await screen.findByRole('link', { name: 'ステージへ' })).toHaveAttribute('href', '/stages/g1-02')

  // もういちど: 最初の字から。さいこうは下がらない
  press('もういちど じゅんび')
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

/** 5字を なぞる。ok の数だけ せいこう */
async function runPractice(ok: number) {
  for (let i = 0; i < 5; i++) {
    await screen.findByText(`${i + 1} / 5 もじめ`)
    press(i < ok ? 'pad-ok' : 'pad-miss')
    press(i === 4 ? 'けっかへ' : 'つぎへ')
  }
}

test('the first clear (4 of 5) gives the full exp to the companion and says the tests are open', async () => {
  const store = await newStore()
  const played = open(store)
  await settled()
  await runPractice(4)
  expect(await screen.findByText('じゅんび クリア！')).toBeInTheDocument()
  expect(screen.getByText('よみバトル・かきバトルに ちょうせん できるよ！')).toBeInTheDocument()
  // 1年: せいこう 4 × ceil(5 / 2)
  expect(screen.getByText('＋12 けいけんち')).toBeInTheDocument()
  expect(screen.getByRole('progressbar')).toBeInTheDocument()
  expect((await store.getMonster())?.exp).toBe(12)
  await waitFor(() => expect(played).toContain('stageClear'), { timeout: 3000 })
})

test('practice exp goes to the current companion', async () => {
  const store = await newStore()
  await store.catchCreature('g1-01', 0, 1)
  await store.setCompanion('g1-01')
  open(store)
  await settled()
  await runPractice(2)
  expect(await screen.findByText('＋6 けいけんち')).toBeInTheDocument()
  expect((await store.getCreature('g1-01'))?.exp).toBe(6)
  expect((await store.getMonster())?.exp).toBe(0)
  expect(screen.queryByText('じゅんび クリア！')).not.toBeInTheDocument()
})

test('after the practice is cleared, practice gives 10% (rounded up)', async () => {
  const store = await newStore()
  open(store)
  await settled()
  await runPractice(4)
  expect(await screen.findByText('＋12 けいけんち')).toBeInTheDocument()
  press('もういちど じゅんび')
  await runPractice(5)
  // 5 × 3 = 15 → 10% で 2
  expect(await screen.findByText('＋2 けいけんち')).toBeInTheDocument()
  expect(screen.queryByText('じゅんび クリア！')).not.toBeInTheDocument()
  await waitFor(async () => expect((await store.getMonster())?.exp).toBe(14))
})

test('an old best practice of 80% counts as cleared (10% exp, no new clear)', async () => {
  const store = await newStore()
  await store.recordPractice('g1-02', 4)
  open(store)
  await settled()
  await runPractice(5)
  expect(await screen.findByText('＋2 けいけんち')).toBeInTheDocument()
  expect(screen.queryByText('じゅんび クリア！')).not.toBeInTheDocument()
})

test('shows the level up from practice exp', async () => {
  const store = await newStore()
  await store.addExp('seiryu', 95)
  const played = open(store)
  await settled()
  await runPractice(3)
  expect(await screen.findByText('＋9 けいけんち')).toBeInTheDocument()
  expect(screen.getByText('レベルアップ！ Lv.1 → Lv.2')).toBeInTheDocument()
  await waitFor(() => expect(played).toContain('levelUp'), { timeout: 3000 })
})

test('no exp line when nothing succeeded', async () => {
  const store = await newStore()
  open(store)
  await settled()
  await runPractice(0)
  expect(await screen.findByText('5もじ中 0もじ せいこう！')).toBeInTheDocument()
  await new Promise((r) => setTimeout(r, 50))
  expect(screen.queryByText(/けいけんち/)).not.toBeInTheDocument()
  expect((await store.getMonster())?.exp).toBe(0)
})

test('the result shows the evolved art and plays the evolve se once', async () => {
  const store = await newStore()
  await store.addExp('seiryu', 895)
  const played = open(store)
  await settled()
  await runPractice(4)
  // 進化は バーが のびきってから
  expect(await screen.findByText('seiryuが しんかした！', undefined, { timeout: 4000 })).toBeInTheDocument()
  expect(document.querySelector('.powerup img')).toHaveAttribute('src', expect.stringContaining('seiryu-2'))
  await waitFor(() => expect(played).toContain('evolve'), { timeout: 5000 })
  expect(played.filter((s) => s === 'evolve')).toHaveLength(1)
}, 10000)

test('the stage link waits until the practice is recorded', async () => {
  const real = await newStore()
  let release: () => void = () => {}
  const gate = new Promise<void>((r) => (release = r))
  const store = Object.assign(Object.create(real), {
    recordPractice: async (id: string, s: number) => {
      await gate
      return real.recordPractice(id, s)
    },
  }) as Store
  open(store)
  await settled()
  await runPractice(4)
  expect(await screen.findByText(/5もじ中 4もじ/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'きろくちゅう…' })).toBeDisabled()
  expect(screen.queryByRole('link', { name: 'ステージへ' })).not.toBeInTheDocument()
  release()
  const link = await screen.findByRole('link', { name: 'ステージへ' })
  expect(link).toHaveAttribute('href', '/stages/g1-02')
  expect((await real.getStageProgress(['g1-02'])).get('g1-02')?.bestPractice).toBe(4)
})

test('a locked stage does not start the practice: back to the stage detail', async () => {
  open(await withMonster(await openStore('test-practice-locked-' + Math.random())))
  expect(await screen.findByText('stage-detail')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /なぞる|できた/ })).not.toBeInTheDocument()
})

test('goes back to the stage list for an unknown stage', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  open(await newStore(), 'nope')
  expect(screen.queryByLabelText(/かんじ/)).not.toBeInTheDocument()
})
