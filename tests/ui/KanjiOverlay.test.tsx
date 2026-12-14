import { readFileSync } from 'node:fs'
import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import { parseStrokeSet } from '../../src/core/strokes'
import type { Point } from '../../src/core/strokes'
import { KanjiOverlay } from '../../src/ui/KanjiOverlay'

const set = parseStrokeSet(JSON.parse(readFileSync('tests/fixtures/strokes-1to10.json', 'utf-8')))
const ju = set['十']

const drawn: Point[][] = [
  [[0.1, 0.5], [0.5, 0.5], [0.9, 0.5]],
  [[0.5, 0.1], [0.5, 0.5], [0.5, 0.9]],
]

test('renders one template path per stroke with an aria-label', () => {
  const { container } = render(<KanjiOverlay strokes={ju} />)
  expect(screen.getByRole('img', { name: 'てほんと かさねた ず' })).toBeTruthy()
  expect(container.querySelectorAll('path')).toHaveLength(2)
  expect(container.querySelectorAll('polyline')).toHaveLength(0)
  expect(container.querySelector('svg')?.getAttribute('viewBox')).toBe('0 0 109 109')
})

test('badStrokes marks only those paths red with class bad', () => {
  const { container } = render(<KanjiOverlay strokes={ju} badStrokes={[1]} />)
  const paths = container.querySelectorAll('path')
  expect(paths[0].classList.contains('bad')).toBe(false)
  expect(paths[1].classList.contains('bad')).toBe(true)
  expect(paths[1].getAttribute('stroke')).toBe('#dc2626')
})

test('drawn strokes are overlaid as one polyline each', () => {
  const { container } = render(<KanjiOverlay strokes={ju} drawn={drawn} />)
  expect(container.querySelectorAll('polyline')).toHaveLength(2)
})

test('a one-point drawn stroke renders as a circle', () => {
  const { container } = render(<KanjiOverlay strokes={ju} drawn={[[[0.5, 0.5]], [[0.1, 0.1], [0.9, 0.9]]]} />)
  expect(container.querySelectorAll('circle')).toHaveLength(1)
  expect(container.querySelectorAll('polyline')).toHaveLength(1)
})
