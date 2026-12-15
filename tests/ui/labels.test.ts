import { expect, test } from 'vitest'
import { LABELS, battleName } from '../../src/ui/labels'

test('the names the child sees live in one place', () => {
  expect(LABELS.practice).toBe('じゅんび')
  expect(battleName('read')).toBe('よみバトル')
  expect(battleName('write')).toBe('かきバトル')
})
