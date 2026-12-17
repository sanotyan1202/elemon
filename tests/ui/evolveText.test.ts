import { expect, test } from 'vitest'
import { evolveText } from '../../src/ui/screens/TestResult'

test('evolveText names the new form when the name changes', () => {
  expect(evolveText('せいりゅう', 'せいうんりゅう')).toBe('せいりゅうは せいうんりゅうに {進化|しんか}した！')
  expect(evolveText('seiryu', 'seiryu')).toBe('seiryuが {進化|しんか}した！')
})
