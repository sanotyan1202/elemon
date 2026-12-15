import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test } from 'vitest'
import App from '../../src/App'
import { seededRng } from '../../src/core/random'
import { openStore } from '../../src/storage/db'
import { BattleArena } from '../../src/ui/BattleArena'
import { grade1Fixture } from '../fixtures'
import { goWithCompanion, makeTestContext, settled, withMonster } from './testContext'

const player = { src: 'art/monsters/seiryu-1.svg', name: 'こりゅう' }
const enemy = { src: 'art/enemies/g1-01.svg', name: 'おにび' }

test('shows the player on the left with level and the enemy with a full HP bar', () => {
  render(<BattleArena player={player} level={3} enemy={enemy} correct={0} hits={6} event={null} />)
  expect(screen.getByText('こりゅう')).toBeInTheDocument()
  expect(screen.getByText('Lv.3')).toBeInTheDocument()
  expect(screen.getByText('おにび')).toBeInTheDocument()
  expect(screen.getByRole('meter')).toHaveAttribute('aria-valuenow', '100')
  expect(document.querySelector('.battle--attack')).toBeNull()
})

test('attack event animates the player and the enemy; hurt event does the opposite', () => {
  const { rerender } = render(
    <BattleArena player={player} level={1} enemy={enemy} correct={1} hits={6} event={{ kind: 'attack', seq: 0 }} />,
  )
  expect(document.querySelector('.battle__player.battle--attack')).not.toBeNull()
  expect(document.querySelector('.battle__enemy.battle--hit')).not.toBeNull()
  rerender(<BattleArena player={player} level={1} enemy={enemy} correct={1} hits={6} event={{ kind: 'hurt', seq: 1 }} />)
  expect(document.querySelector('.battle__enemy.battle--lunge')).not.toBeNull()
  expect(document.querySelector('.battle__player.battle--stagger')).not.toBeNull()
  expect(document.querySelector('.battle--attack')).toBeNull()
})

test('enemy blinks when HP reaches 0', () => {
  render(<BattleArena player={player} level={1} enemy={enemy} correct={6} hits={6} event={null} />)
  expect(screen.getByRole('meter')).toHaveAttribute('aria-valuenow', '0')
  expect(document.querySelector('.battle__enemy.battle--weak')).not.toBeNull()
})

test('the winning hit shows the hit animation instead of the weak blink', () => {
  render(<BattleArena player={player} level={1} enemy={enemy} correct={6} hits={6} event={{ kind: 'attack', seq: 0 }} />)
  expect(document.querySelector('.battle__enemy.battle--hit')).not.toBeNull()
  expect(document.querySelector('.battle__enemy.battle--weak')).toBeNull()
})

async function startRead(hash = '#/') {
  window.location.hash = hash
  const store = await withMonster(await openStore('test-battle-' + Math.random()))
  const gradeMap = Object.fromEntries(grade1Fixture.kanji.map((k) => [k.char, 1 as const]))
  render(<App context={makeTestContext(store, { gradeMap, rng: seededRng(7) })} />)
  await settled()
  const user = userEvent.setup()
  await user.click(screen.getByRole('link', { name: 'がくねんテスト' }))
  await user.click(screen.getByRole('link', { name: '1ねん' }))
  await user.click(screen.getByRole('link', { name: 'よみ' }))
  await goWithCompanion(user)
  await screen.findByText(/もんめ/)
  await screen.findByRole('meter')
  return user
}

const targetReading = () => {
  const char = document.querySelector('.sentence-target')!.textContent!
  return grade1Fixture.examples.find((e) => e.char === char)!.targetReading
}

test('plays the attack animation and lowers enemy HP after a correct answer', async () => {
  const user = await startRead()
  expect(screen.getByRole('meter')).toHaveAttribute('aria-valuenow', '100')
  await user.click(screen.getByRole('button', { name: targetReading() }))
  expect(document.querySelector('.battle--attack')).not.toBeNull()
  const now = Number(screen.getByRole('meter').getAttribute('aria-valuenow'))
  expect(now).toBeGreaterThan(80)
  expect(now).toBeLessThan(86)
})

test('plays the hurt animation after a wrong answer and keeps HP', async () => {
  const user = await startRead()
  const right = targetReading()
  const wrong = screen.getAllByRole('button').find((b) => b.className.includes('choice') && b.textContent !== right)!
  await user.click(wrong)
  expect(document.querySelector('.battle--stagger')).not.toBeNull()
  expect(document.querySelector('.battle--lunge')).not.toBeNull()
  expect(screen.getByRole('meter')).toHaveAttribute('aria-valuenow', '100')
})

test('keeps the same enemy for the whole test', async () => {
  const user = await startRead()
  const name = () => document.querySelector('.battle__side--enemy .battle__name')!.textContent
  const first = name()
  expect(first).toBe('enemy1')
  await user.click(screen.getByRole('button', { name: targetReading() }))
  await user.click(await screen.findByRole('button', { name: 'つぎへ' }))
  expect(name()).toBe(first)
})
