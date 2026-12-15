import { readFileSync } from 'node:fs'
import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import { parseStrokeSet } from '../../src/core/strokes'
import type { Point } from '../../src/core/strokes'
import { KanjiSideBySide } from '../../src/ui/KanjiSideBySide'

const set = parseStrokeSet(JSON.parse(readFileSync('tests/fixtures/strokes-1to10.json', 'utf-8')))
const ju = set['十']

const drawn: Point[][] = [
  [[0.1, 0.5], [0.5, 0.5], [0.9, 0.5]],
  [[0.5, 0.1], [0.5, 0.5], [0.5, 0.9]],
]

test('shows the drawn character and the model side by side, not overlaid', () => {
  const { container } = render(<KanjiSideBySide model={ju} drawn={drawn} badStrokes={[]} matches={[0, 1]} />)
  expect(screen.getByText('かいた じ')).toBeTruthy()
  expect(screen.getByText('おてほん')).toBeTruthy()
  const boxes = container.querySelectorAll('svg')
  expect(boxes).toHaveLength(2)
  expect(screen.getByRole('img', { name: 'かいた じ' })).toBeTruthy()
  expect(screen.getByRole('img', { name: 'おてほん' })).toBeTruthy()
  expect(boxes[0].querySelectorAll('polyline')).toHaveLength(2)
  expect(boxes[0].querySelectorAll('path')).toHaveLength(0)
  expect(boxes[1].querySelectorAll('path')).toHaveLength(2)
  expect(boxes[1].querySelectorAll('polyline')).toHaveLength(0)
})

test('marks the drawn stroke matched to a bad model stroke in red', () => {
  const { container } = render(<KanjiSideBySide model={ju} drawn={drawn} badStrokes={[0]} matches={[1, 0]} />)
  const [left, right] = Array.from(container.querySelectorAll('svg'))
  const lines = left.querySelectorAll('polyline')
  expect(lines[1].classList.contains('bad')).toBe(true)
  expect(lines[0].classList.contains('bad')).toBe(false)
  const paths = right.querySelectorAll('path')
  expect(paths[0].classList.contains('bad')).toBe(true)
  expect(paths[1].classList.contains('bad')).toBe(false)
})

test('with no matches (stroke-count) nothing is drawn red on the left', () => {
  const { container } = render(<KanjiSideBySide model={ju} drawn={drawn} badStrokes={[0, 1]} matches={[]} />)
  expect(container.querySelectorAll('svg')[0].querySelectorAll('.bad')).toHaveLength(0)
})

test('a one-point drawn stroke renders as a circle', () => {
  const { container } = render(
    <KanjiSideBySide model={ju} drawn={[[[0.5, 0.5]], [[0.1, 0.1], [0.9, 0.9]]]} badStrokes={[]} matches={[0, 1]} />,
  )
  expect(container.querySelectorAll('circle')).toHaveLength(1)
  expect(container.querySelectorAll('polyline')).toHaveLength(1)
})
