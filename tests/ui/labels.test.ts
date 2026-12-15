import { expect, test } from 'vitest'
import { LABELS, battleName, worldName } from '../../src/ui/labels'

test('the names the child sees live in one place', () => {
  expect(LABELS.practice).toBe('じゅんび')
  expect(battleName('read')).toBe('よみバトル')
  expect(battleName('write')).toBe('かきバトル')
  expect(worldName(1)).toBe('ワールド1（1ねんせい）')
  expect(worldName(4)).toBe('ワールド4（4ねんせい）')
})
