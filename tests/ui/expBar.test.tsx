import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { expOfLevel } from '../../src/core/growth'
import { frameAt, planExp } from '../../src/ui/ExpBar'
import { ExpBar } from '../../src/ui/ExpBar'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout'] })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const run = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })

function reduceMotion() {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }))
}

test('static use: no animation props shows the exp as before', () => {
  render(<ExpBar exp={45} />)
  expect(screen.getByText('Lv.1')).toBeInTheDocument()
  expect(screen.getByText('つぎの レベルまで あと 30 けいけんち')).toBeInTheDocument()
  // Lv.1 → 2 は 75 けいけんち。45 は 60%
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '60')
})

test('the plan keeps the whole animation within about 3 seconds', () => {
  const p = planExp(0, expOfLevel(51))
  expect(p.levels).toBe(50)
  expect(p.fillMs + p.holdMs * p.levels).toBeLessThanOrEqual(3000)
  expect(frameAt(p, 3000).done).toBe(true)
  expect(frameAt(p, 0).done).toBe(false)
})

test('fills from the old exp to the new exp and counts the gain up', () => {
  render(<ExpBar exp={60} fromExp={15} name="あおい" showGain />)
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '20')
  run(400)
  const mid = Number(screen.getByRole('progressbar').getAttribute('aria-valuenow'))
  expect(mid).toBeGreaterThan(20)
  expect(mid).toBeLessThan(80)
  run(2000)
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '80')
  expect(screen.getByText('つぎの レベルまで あと 15 けいけんち')).toBeInTheDocument()
  expect(screen.getByText('＋45 けいけんち')).toBeInTheDocument()
  expect(document.querySelector('.exp-gain b')?.textContent).toBe('45')
  expect(screen.getByText('あおい')).toBeInTheDocument()
})

test('a level up flashes at 100%, calls onLevelUp once, then continues from 0', () => {
  const onLevelUp = vi.fn()
  const onDone = vi.fn()
  render(<ExpBar exp={105} fromExp={60} showGain name="x" onLevelUp={onLevelUp} onDone={onDone} />)
  let flashed = false
  for (let i = 0; i < 200; i++) {
    run(16)
    if (document.querySelector('.exp-bar--flash')) {
      flashed = true
      expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100')
      expect(document.querySelector('.exp-pop')?.textContent).toContain('Lv.1 → Lv.2')
      break
    }
  }
  expect(flashed).toBe(true)
  expect(onLevelUp).toHaveBeenCalledTimes(1)
  expect(onLevelUp).toHaveBeenCalledWith(1, 2)
  expect(onDone).not.toHaveBeenCalled()
  run(3000)
  expect(onLevelUp).toHaveBeenCalledTimes(1)
  expect(onDone).toHaveBeenCalledTimes(1)
  expect(screen.getByText('Lv.2')).toBeInTheDocument()
  expect(screen.getByText('つぎの レベルまで あと 70 けいけんち')).toBeInTheDocument()
  expect(screen.getByText('レベルアップ！ Lv.1 → Lv.2')).toBeInTheDocument()
})

test('crossing several levels calls onLevelUp once per level, in order, within 3 seconds', () => {
  const onLevelUp = vi.fn()
  const onDone = vi.fn()
  render(<ExpBar exp={350} fromExp={50} onLevelUp={onLevelUp} onDone={onDone} showGain name="x" />)
  run(3100)
  expect(onLevelUp.mock.calls).toEqual([[1, 2], [2, 3], [3, 4]])
  expect(onDone).toHaveBeenCalledTimes(1)
  expect(screen.getByText('つぎの レベルまで あと 100 けいけんち')).toBeInTheDocument()
  expect(screen.getByText('レベルアップ！ Lv.1 → Lv.4')).toBeInTheDocument()
  expect(screen.getByText('＋300 けいけんち')).toBeInTheDocument()
})

test('landing exactly on a level boundary ends at 0 of the next level', () => {
  const onLevelUp = vi.fn()
  render(<ExpBar exp={175} fromExp={50} onLevelUp={onLevelUp} />)
  run(3100)
  expect(onLevelUp).toHaveBeenCalledTimes(2)
  expect(screen.getByText('Lv.3')).toBeInTheDocument()
  expect(screen.getByText('つぎの レベルまで あと 125 けいけんち')).toBeInTheDocument()
})

test('prefers-reduced-motion jumps to the final state with no count-up', () => {
  reduceMotion()
  const onLevelUp = vi.fn()
  const onDone = vi.fn()
  render(<ExpBar exp={250} fromExp={50} showGain name="x" onLevelUp={onLevelUp} onDone={onDone} />)
  expect(screen.getByText('Lv.3')).toBeInTheDocument()
  expect(screen.getByText('つぎの レベルまで あと 50 けいけんち')).toBeInTheDocument()
  expect(document.querySelector('.exp-gain b')?.textContent).toBe('200')
  expect(onDone).toHaveBeenCalledTimes(1)
  expect(onLevelUp).toHaveBeenCalledTimes(1)
  expect(onLevelUp).toHaveBeenCalledWith(1, 3)
})

test('no gain: no animation, done right away', () => {
  const onDone = vi.fn()
  render(<ExpBar exp={40} fromExp={40} showGain onDone={onDone} />)
  expect(screen.queryByText(/＋/)).not.toBeInTheDocument()
  expect(screen.getByText('Lv.1')).toBeInTheDocument()
  expect(onDone).toHaveBeenCalledTimes(1)
})
