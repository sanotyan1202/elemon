import { describe, expect, it } from 'vitest'
import { dismissReminder, REMINDER_INTERVAL_MS, shouldShowReminder, type ReminderInput } from '../../src/core/saveReminder'

const DAY = 24 * 60 * 60 * 1000
const base: ReminderInput = { guest: true, startedAt: 1000, bossCleared: false, now: 1000, memory: {} }

describe('save reminder rules', () => {
  it('is only for guests', () => {
    expect(shouldShowReminder({ ...base, guest: false, bossCleared: true, now: base.startedAt + 30 * DAY })).toBe(false)
  })

  it('is not shown right after starting', () => {
    expect(shouldShowReminder(base)).toBe(false)
    expect(shouldShowReminder({ ...base, now: base.startedAt + 6 * DAY })).toBe(false)
  })

  it('is shown at the first boss cleared, once', () => {
    const input = { ...base, bossCleared: true, now: base.startedAt + DAY }
    expect(shouldShowReminder(input)).toBe(true)
    const memory = dismissReminder({}, input)
    expect(shouldShowReminder({ ...input, memory })).toBe(false)
    expect(shouldShowReminder({ ...input, memory, now: input.now + DAY })).toBe(false)
  })

  it('comes back about every 7 days after it was closed', () => {
    const first = { ...base, now: base.startedAt + REMINDER_INTERVAL_MS }
    expect(shouldShowReminder(first)).toBe(true)
    const memory = dismissReminder({}, first)
    expect(shouldShowReminder({ ...first, memory, now: first.now + 6 * DAY })).toBe(false)
    expect(shouldShowReminder({ ...first, memory, now: first.now + 7 * DAY })).toBe(true)
  })

  it('a new start (after a logout or erase) counts again from the new start and the boss milestone returns', () => {
    const old = dismissReminder({}, { startedAt: 1000, bossCleared: true, now: 2000 })
    const restarted = { ...base, startedAt: 50 * DAY, memory: old }
    expect(shouldShowReminder({ ...restarted, now: 51 * DAY })).toBe(false)
    expect(shouldShowReminder({ ...restarted, now: 51 * DAY, bossCleared: true })).toBe(true)
  })
})
