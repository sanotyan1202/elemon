import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { FALLBACK_SRC, MonsterImage } from '../../src/ui/MonsterImage'

describe('MonsterImage', () => {
  it('renders the art with its name as alt text', () => {
    render(<MonsterImage art={{ src: 'art/monsters/seiryu-1.svg', name: 'こりゅう' }} facing="right" className="me" />)
    const img = screen.getByAltText('こりゅう')
    expect(img).toHaveAttribute('src', 'art/monsters/seiryu-1.svg')
    expect(img).toHaveClass('me')
    expect(img).not.toHaveClass('flip')
  })

  it('adds a flip class when facing left', () => {
    render(<MonsterImage art={{ src: 'art/monsters/seiryu-1.svg', name: 'こりゅう' }} facing="left" />)
    expect(screen.getByAltText('こりゅう')).toHaveClass('flip')
  })

  it('switches to the fallback image once when the image fails to load', () => {
    render(<MonsterImage art={{ src: 'art/missing.svg', name: 'なぞ' }} facing="right" />)
    const img = screen.getByAltText('なぞ')
    fireEvent.error(img)
    expect(img).toHaveAttribute('src', FALLBACK_SRC)
    expect(FALLBACK_SRC).toBe('art/fallback-enemy.svg')
    fireEvent.error(img)
    expect(img).toHaveAttribute('src', FALLBACK_SRC)
  })

  it('resets when given new art', () => {
    const { rerender } = render(<MonsterImage art={{ src: 'art/a.svg', name: 'a' }} facing="right" />)
    fireEvent.error(screen.getByAltText('a'))
    rerender(<MonsterImage art={{ src: 'art/b.svg', name: 'b' }} facing="right" />)
    expect(screen.getByAltText('b')).toHaveAttribute('src', 'art/b.svg')
  })
})
