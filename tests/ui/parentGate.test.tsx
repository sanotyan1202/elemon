import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { seededRng } from '../../src/core/random'
import { checkGateAnswer, ExternalLink, makeGateQuestion, ParentGate } from '../../src/ui/ParentGate'
import { answerGate } from './gateHelper'

describe('parent gate questions', () => {
  it('are a two-digit times two-digit multiplication', () => {
    const rng = seededRng(7)
    for (let i = 0; i < 300; i++) {
      const q = makeGateQuestion(rng)
      expect(q.a).toBeGreaterThanOrEqual(13)
      expect(q.a).toBeLessThanOrEqual(99)
      expect(q.a % 10).not.toBe(0)
      expect(q.b).toBeGreaterThanOrEqual(12)
      expect(q.b).toBeLessThanOrEqual(99)
      expect(q.b % 10).not.toBe(0)
    }
  })

  it('accept only the right number (full-width digits too)', () => {
    const q = { a: 23, b: 7 }
    expect(checkGateAnswer(q, '161')).toBe(true)
    expect(checkGateAnswer(q, ' １６１ ')).toBe(true)
    expect(checkGateAnswer(q, '160')).toBe(false)
    expect(checkGateAnswer(q, '')).toBe(false)
    expect(checkGateAnswer(q, '161a')).toBe(false)
  })
})

describe('ParentGate', () => {
  it('passes with the right answer', async () => {
    const user = userEvent.setup()
    const onPass = vi.fn()
    const onClose = vi.fn()
    render(<ParentGate onPass={onPass} onClose={onClose} />)
    await answerGate(user)
    expect(onPass).toHaveBeenCalledTimes(1)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('closes on a wrong answer', async () => {
    const user = userEvent.setup()
    const onPass = vi.fn()
    const onClose = vi.fn()
    render(<ParentGate onPass={onPass} onClose={onClose} />)
    await answerGate(user, false)
    expect(onPass).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('an external link opens only after the gate, with a new question each time', async () => {
    const user = userEvent.setup()
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    render(<ExternalLink href="https://example.com/">https://example.com/</ExternalLink>)
    const link = screen.getByRole('link', { name: 'https://example.com/' })
    expect(link).toHaveAttribute('href', 'https://example.com/')

    await user.click(link)
    expect(open).not.toHaveBeenCalled()
    await answerGate(user, false)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(open).not.toHaveBeenCalled()

    await user.click(link)
    await answerGate(user)
    expect(open).toHaveBeenCalledWith('https://example.com/', '_blank', 'noopener,noreferrer')
    open.mockRestore()
  })
})
