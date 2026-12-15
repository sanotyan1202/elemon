import { expect, test } from 'vitest'
import { LABELS, battleName, questionKindName, worldName } from '../../src/ui/labels'

test('the names the child sees live in one place', () => {
  expect('practice' in LABELS).toBe(false)
  expect(LABELS.battle).toBe('バトル')
  expect(battleName('read')).toBe('よみバトル')
  expect(battleName('write')).toBe('かきバトル')
  expect(questionKindName('read')).toBe('よみ')
  expect(questionKindName('write')).toBe('かき')
  expect(worldName(1)).toBe('ワールド1（1ねんせい）')
  expect(worldName(4)).toBe('ワールド4（4ねんせい）')
})
