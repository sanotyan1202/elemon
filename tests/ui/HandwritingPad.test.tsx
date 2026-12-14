import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { HandwritingPad } from '../../src/ui/HandwritingPad'

let rect = { left: 0, top: 0, width: 100, height: 100 }

beforeEach(() => {
  rect = { left: 0, top: 0, width: 100, height: 100 }
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    () => ({ ...rect, right: rect.left + rect.width, bottom: rect.top + rect.height, x: rect.left, y: rect.top, toJSON: () => ({}) }) as DOMRect,
  )
})
afterEach(() => vi.restoreAllMocks())

const area = () => screen.getByRole('img', { name: 'かく ところ' })
const down = (id: number, x: number, y: number) => fireEvent.pointerDown(area(), { pointerId: id, clientX: x, clientY: y })
const move = (id: number, x: number, y: number) => fireEvent.pointerMove(area(), { pointerId: id, clientX: x, clientY: y })
const up = (id: number, x: number, y: number) => fireEvent.pointerUp(area(), { pointerId: id, clientX: x, clientY: y })
const stroke = (id: number, pts: [number, number][]) => {
  down(id, ...pts[0])
  pts.slice(1, -1).forEach((p) => move(id, ...p))
  up(id, ...pts[pts.length - 1])
}
const btn = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement

test('submits two strokes with normalized coordinates', () => {
  const onSubmit = vi.fn()
  render(<HandwritingPad onSubmit={onSubmit} />)
  stroke(1, [[10, 10], [50, 50], [90, 90]])
  stroke(1, [[20, 80], [80, 20]])
  expect(screen.getByText('2かく')).toBeTruthy()
  fireEvent.click(btn('こたえあわせ'))
  const strokes = onSubmit.mock.calls[0][0]
  expect(strokes).toHaveLength(2)
  expect(strokes[0][0]).toEqual([0.1, 0.1])
  expect(strokes[0][strokes[0].length - 1]).toEqual([0.9, 0.9])
})

test('undo removes the last stroke, clear removes all', () => {
  render(<HandwritingPad onSubmit={() => {}} />)
  stroke(1, [[10, 10], [50, 50]])
  stroke(1, [[20, 80], [80, 20]])
  fireEvent.click(btn('もどす'))
  expect(screen.getByText('1かく')).toBeTruthy()
  stroke(1, [[20, 80], [80, 20]])
  fireEvent.click(btn('けす'))
  expect(screen.getByText('0かく')).toBeTruthy()
})

test('all buttons disabled with zero strokes', () => {
  render(<HandwritingPad onSubmit={() => {}} />)
  for (const n of ['こたえあわせ', 'けす', 'もどす']) expect(btn(n).disabled).toBe(true)
})

test('records points outside the box', () => {
  const onSubmit = vi.fn()
  render(<HandwritingPad onSubmit={onSubmit} />)
  stroke(1, [[50, 50], [150, 50]])
  fireEvent.click(btn('こたえあわせ'))
  expect(onSubmit.mock.calls[0][0][0].some((p: number[]) => p[0] === 1.5)).toBe(true)
})

test('a tap without move counts as one single-point stroke', () => {
  const onSubmit = vi.fn()
  render(<HandwritingPad onSubmit={onSubmit} />)
  down(1, 30, 40)
  up(1, 30, 40)
  expect(screen.getByText('1かく')).toBeTruthy()
  fireEvent.click(btn('こたえあわせ'))
  expect(onSubmit.mock.calls[0][0]).toEqual([[[0.3, 0.4]]])
})

test('ignores a second pointer while one is drawing', () => {
  const onSubmit = vi.fn()
  render(<HandwritingPad onSubmit={onSubmit} />)
  down(1, 10, 10)
  down(2, 90, 90)
  move(2, 95, 95)
  move(1, 30, 30)
  up(2, 95, 95)
  up(1, 30, 30)
  expect(screen.getByText('1かく')).toBeTruthy()
  fireEvent.click(btn('こたえあわせ'))
  const pts: number[][] = onSubmit.mock.calls[0][0][0]
  expect(pts.every((p) => p[0] <= 0.3)).toBe(true)
})

test('pointercancel ends the stroke so a new pointer can draw', () => {
  render(<HandwritingPad onSubmit={() => {}} />)
  down(1, 10, 10)
  fireEvent.pointerCancel(area(), { pointerId: 1, clientX: 10, clientY: 10 })
  stroke(2, [[20, 20], [60, 60]])
  expect(screen.getByText('1かく')).toBeTruthy()
})

test('pointercancel drops a single-point stroke but keeps multi-point ones', () => {
  render(<HandwritingPad onSubmit={() => {}} />)
  down(1, 10, 10)
  fireEvent.pointerCancel(area(), { pointerId: 1, clientX: 10, clientY: 10 })
  expect(screen.getByText('0かく')).toBeTruthy()
  down(1, 10, 10)
  move(1, 50, 50)
  fireEvent.pointerCancel(area(), { pointerId: 1, clientX: 50, clientY: 50 })
  expect(screen.getByText('1かく')).toBeTruthy()
})

test('lostpointercapture ends the stroke so the pad never stays locked', () => {
  render(<HandwritingPad onSubmit={() => {}} />)
  down(1, 10, 10)
  move(1, 50, 50)
  fireEvent.lostPointerCapture(area(), { pointerId: 1 })
  expect(screen.getByText('1かく')).toBeTruthy()
  stroke(2, [[20, 20], [60, 60]])
  expect(screen.getByText('2かく')).toBeTruthy()
})

test('zero-size rect ignores input (no NaN points)', () => {
  rect = { left: 0, top: 0, width: 0, height: 0 }
  render(<HandwritingPad onSubmit={() => {}} />)
  stroke(1, [[10, 10], [50, 50]])
  expect(screen.getByText('0かく')).toBeTruthy()
})

test('disabled ignores input and disables buttons', () => {
  render(<HandwritingPad onSubmit={() => {}} disabled />)
  stroke(1, [[10, 10], [50, 50]])
  expect(screen.getByText('0かく')).toBeTruthy()
  for (const n of ['こたえあわせ', 'けす', 'もどす']) expect(btn(n).disabled).toBe(true)
})

test('disabled after drawing disables the buttons', () => {
  const { rerender } = render(<HandwritingPad onSubmit={() => {}} />)
  stroke(1, [[10, 10], [50, 50]])
  rerender(<HandwritingPad onSubmit={() => {}} disabled />)
  for (const n of ['こたえあわせ', 'けす', 'もどす']) expect(btn(n).disabled).toBe(true)
})

test('renders guide paths and custom submit label', () => {
  const { container } = render(<HandwritingPad onSubmit={() => {}} guide={['M10,10 L90,90', 'M10,90 L90,10']} submitLabel="おわり" />)
  expect(container.querySelectorAll('path')).toHaveLength(2)
  expect(btn('おわり')).toBeTruthy()
})

test('drawing area has touch-action none', () => {
  render(<HandwritingPad onSubmit={() => {}} />)
  expect(area().style.touchAction).toBe('none')
})
