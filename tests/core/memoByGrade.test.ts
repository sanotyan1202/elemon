import { expect, test, vi } from 'vitest'
import { memoByGrade } from '../../src/core/memoByGrade'

test('returns the same promise on a second call and loads once per grade', async () => {
  const load = vi.fn(async (g: number) => ({ g }))
  const memo = memoByGrade(load as never)
  const a = memo(1)
  expect(memo(1)).toBe(a)
  expect(load).toHaveBeenCalledTimes(1)
  await memo(2)
  expect(load).toHaveBeenCalledTimes(2)
})

test('evicts a rejected load so the next call retries', async () => {
  const load = vi.fn<(g: number) => Promise<string>>()
  load.mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce('ok')
  const memo = memoByGrade(load as never)
  await expect(memo(1)).rejects.toThrow('boom')
  await expect(memo(1)).resolves.toBe('ok')
  expect(load).toHaveBeenCalledTimes(2)
})
