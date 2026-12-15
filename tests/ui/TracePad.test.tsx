import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { SoundEngine } from '../../src/audio/sound'
import { openStore } from '../../src/storage/db'
import { AppContext } from '../../src/ui/AppContext'
import { TracePad } from '../../src/ui/TracePad'
import { makeTestContext, strokeFixture } from './testContext'

const model = strokeFixture['三']

beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    () => ({ left: 0, top: 0, width: 300, height: 300, right: 300, bottom: 300, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect,
  )
})
afterEach(() => vi.restoreAllMocks())

const area = () => screen.getByRole('img', { name: 'かく ところ' })
type Pts = readonly (readonly [number, number])[]
const draw = (pts: Pts) => {
  const at = (p: readonly [number, number]) => ({ pointerId: 1, clientX: p[0] * 300, clientY: p[1] * 300 })
  fireEvent.pointerDown(area(), at(pts[0]))
  pts.slice(1, -1).forEach((p) => fireEvent.pointerMove(area(), at(p)))
  fireEvent.pointerUp(area(), at(pts[pts.length - 1]))
}
const stroke = (i: number) => draw(model.pts[i] as Pts)
const wrong: Pts = [[0.5, 0.1], [0.5, 0.5], [0.5, 0.9]]

async function setup(onDone = vi.fn()) {
  const log: string[] = []
  const sound: SoundEngine = {
    unlock() {},
    playBgm() {},
    playSe: (s) => log.push(s),
    apply() {},
    setPaused() {},
  }
  const store = await openStore('test-trace-' + Math.random())
  render(
    <AppContext.Provider value={makeTestContext(store, { sound })}>
      <TracePad model={model} onDone={onDone} snapMs={0} />
    </AppContext.Provider>,
  )
  return { log, onDone }
}

const next = () => document.querySelector('.tp__next')?.getAttribute('d')

test('highlights the next stroke and snaps a correct stroke', async () => {
  const { log } = await setup()
  expect(next()).toBe(model.d[0])
  stroke(0)
  expect(log).toEqual(['snap'])
  expect(next()).toBe(model.d[1])
  expect(document.querySelectorAll('.tp__done')).toHaveLength(1)
})

test('rejects an out-of-order stroke and asks for the same stroke again', async () => {
  const { log, onDone } = await setup()
  stroke(1)
  expect(log).toEqual(['strokeMiss'])
  expect(next()).toBe(model.d[0])
  expect(document.querySelectorAll('.tp__done')).toHaveLength(0)
  stroke(0)
  stroke(1)
  stroke(2)
  expect(onDone).toHaveBeenCalledWith({ mistakes: 1, assisted: false })
})

test('auto-completes a stroke after three misses and reports assisted', async () => {
  const { log, onDone } = await setup()
  draw(wrong)
  draw(wrong)
  expect(document.querySelectorAll('.tp__done')).toHaveLength(0)
  draw(wrong)
  expect(log).toEqual(['strokeMiss', 'strokeMiss', 'strokeMiss'])
  expect(document.querySelectorAll('.tp__done')).toHaveLength(1)
  expect(next()).toBe(model.d[1])
  stroke(1)
  stroke(2)
  expect(onDone).toHaveBeenCalledTimes(1)
  expect(onDone).toHaveBeenCalledWith({ mistakes: 3, assisted: true })
})

test('reports zero mistakes when every stroke is right the first time', async () => {
  const { onDone } = await setup()
  stroke(0)
  stroke(1)
  expect(onDone).not.toHaveBeenCalled()
  stroke(2)
  expect(onDone).toHaveBeenCalledWith({ mistakes: 0, assisted: false })
})

test('retry button starts over', async () => {
  await setup()
  stroke(0)
  act(() => screen.getByRole('button', { name: 'もういちど' }).click())
  expect(document.querySelectorAll('.tp__done')).toHaveLength(0)
  expect(next()).toBe(model.d[0])
})

test('a missed stroke flashes red and disappears', async () => {
  await setup()
  vi.useFakeTimers()
  try {
    draw(wrong)
    expect(document.querySelector('.tp__miss')).not.toBeNull()
    act(() => {
      vi.advanceTimersByTime(500)
    })
    expect(document.querySelector('.tp__miss')).toBeNull()
  } finally {
    vi.useRealTimers()
  }
})
