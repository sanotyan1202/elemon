import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import App from '../../src/App'
import { gradeArtUrls } from '../../src/core/artCache'
import { openStore } from '../../src/storage/db'
import { artFixture, clearPractice, goWithCompanion, makeTestContext, settled, withMonster } from './testContext'

beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    () => ({ left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect,
  )
})
afterEach(() => vi.restoreAllMocks())

const newStore = async () => clearPractice(await withMonster(await openStore('test-artwarm-' + Math.random())))

test('the stage detail warms the art of its world', async () => {
  const warmArt = vi.fn(async () => {})
  window.location.hash = '#/stages/g1-01'
  render(<App context={makeTestContext(await newStore(), { warmArt })} />)
  await settled()
  await vi.waitFor(() => expect(warmArt).toHaveBeenCalledWith(gradeArtUrls(artFixture, 1, 'seiryu')))
})

test('the world map warms a world once its area is on screen', async () => {
  const seen: Element[] = []
  class FakeIO {
    cb: IntersectionObserverCallback
    constructor(cb: IntersectionObserverCallback) {
      this.cb = cb
    }
    observe(el: Element) {
      seen.push(el)
      this.cb([{ isIntersecting: true, target: el } as unknown as IntersectionObserverEntry], this as unknown as IntersectionObserver)
    }
    disconnect() {}
  }
  vi.stubGlobal('IntersectionObserver', FakeIO)
  const warmArt = vi.fn(async () => {})
  window.location.hash = '#/stages'
  render(<App context={makeTestContext(await newStore(), { warmArt })} />)
  await settled()
  await vi.waitFor(() => expect(warmArt).toHaveBeenCalledWith(gradeArtUrls(artFixture, 1, 'seiryu')))
  expect(seen.length).toBeGreaterThan(0)
  vi.unstubAllGlobals()
})

test('a battle warms its enemy art while choosing, and starts even if the art never loads (up to the limit)', async () => {
  // 読み終わらない（オフラインで まだ 来ていない ワールド）
  const warmArt = vi.fn(() => new Promise<void>(() => {}))
  window.location.hash = '#/stages/g1-01/read'
  render(<App context={makeTestContext(await newStore(), { warmArt })} />)
  await settled()
  // なかまの 絵（最初の子）も うしろで 読む
  expect(warmArt).toHaveBeenCalledWith(artFixture.byId.get('seiryu')!.forms)
  await vi.waitFor(() => expect(warmArt).toHaveBeenCalledWith(['art/enemies/g1-01.svg']))
  await goWithCompanion(userEvent.setup())
  expect(warmArt).toHaveBeenLastCalledWith(['art/enemies/g1-01.svg'], { first: true })
  expect(screen.getByText('よみこみちゅう…')).toBeInTheDocument()
  expect(await screen.findByText(/もんめ/, {}, { timeout: 3000 })).toBeInTheDocument()
})
