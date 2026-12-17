import { expect, test } from 'vitest'
import { kanjify, plainText } from '../../src/core/kanjiText'
import { LABELS, battleName, questionKindName, worldName } from '../../src/ui/labels'

test('the names the child sees live in one place', () => {
  expect('practice' in LABELS).toBe(false)
  expect(LABELS.battle).toBe('バトル')
  expect(plainText(battleName('read'))).toBe('よみバトル')
  expect(plainText(battleName('write'))).toBe('かきバトル')
  expect(plainText(questionKindName('read'))).toBe('よみ')
  expect(plainText(questionKindName('write'))).toBe('かき')
  expect(plainText(worldName(1))).toBe('ワールド1（10きゅう）')
  expect(plainText(worldName(4))).toBe('ワールド4（7きゅう）')
})

test('the names use kanji the child has learned', () => {
  expect(kanjify(battleName('read'), new Set(['読']))).toBe('読みバトル')
  expect(kanjify(worldName(1), new Set(['級']))).toBe('ワールド1（10級）')
})
