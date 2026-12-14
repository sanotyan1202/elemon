import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { SentenceView } from '../../src/ui/SentenceView'

describe('SentenceView', () => {
  it('renders plain, target and blank parts with classes', () => {
    render(
      <SentenceView
        parts={[
          { text: '山', kind: 'target' },
          { text: 'にのぼる', kind: 'plain' },
          { text: '（やま）', kind: 'blank' },
        ]}
      />,
    )
    expect(screen.getByText('山')).toHaveClass('sentence-target')
    expect(screen.getByText('（やま）')).toHaveClass('sentence-blank')
    expect(screen.getByText('にのぼる')).toBeInTheDocument()
  })
})
