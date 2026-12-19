import { render, screen, waitFor } from '@testing-library/react'
import { expOfLevel } from '../../src/core/growth'
import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'react'
import { expect, test } from 'vitest'
import App from '../../src/App'
import { parseArtManifest } from '../../src/core/art'
import { seededRng } from '../../src/core/random'
import { openStore, type Store } from '../../src/storage/db'
import { BattleArena } from '../../src/ui/BattleArena'
import { grade1Fixture } from '../fixtures'
import { clearStages, goWithCompanion, makeTestContext, settled, withMonster, NO_STROKES } from './testContext'

const player = { src: 'art/monsters/seiryu-1.svg', name: 'こりゅう' }
const enemy = { src: 'art/enemies/g1-01.svg', name: 'おにび' }

type ArenaProps = ComponentProps<typeof BattleArena>
const arena = (p: Partial<ArenaProps>) => (
  <BattleArena
    player={player}
    level={1}
    playerHp={50}
    playerMaxHp={50}
    enemy={enemy}
    enemyLevel={4}
    correct={0}
    hits={6}
    event={null}
    {...p}
  />
)

const enemyMeter = () => screen.getByRole('meter', { name: 'てきの たいりょく' })
const playerMeter = () => screen.getByRole('meter', { name: 'じぶんの たいりょく' })

test('shows the player on the left with level and HP, and the enemy with its level and a full HP bar', () => {
  render(arena({ level: 3 }))
  expect(screen.getByText('こりゅう')).toBeInTheDocument()
  expect(screen.getByText('Lv.3')).toBeInTheDocument()
  expect(screen.getByText('おにび')).toBeInTheDocument()
  expect(screen.getByText('Lv.4')).toBeInTheDocument()
  // 敵の Lv は 名前の となり
  expect(document.querySelector('.battle__side--enemy .battle__nameline')?.textContent).toBe('おにびLv.4')
  expect(enemyMeter()).toHaveAttribute('aria-valuenow', '100')
  expect(playerMeter()).toHaveAttribute('aria-valuenow', '100')
  expect(screen.getByText('50/50')).toBeInTheDocument()
  expect(document.querySelector('.battle--attack')).toBeNull()
})

test('attack event animates the player and the enemy; hurt event does the opposite with a red flash and the damage', () => {
  const { rerender } = render(arena({ correct: 1, event: { kind: 'attack', seq: 0 }, damage: 10 }))
  expect(document.querySelector('.battle__player.battle--attack')).not.toBeNull()
  expect(document.querySelector('.battle__enemy.battle--hit')).not.toBeNull()
  expect(document.querySelector('.battle__damage')).toBeNull()
  rerender(arena({ correct: 1, event: { kind: 'hurt', seq: 1 }, playerHp: 40, damage: 10 }))
  expect(document.querySelector('.battle__enemy.battle--lunge')).not.toBeNull()
  expect(document.querySelector('.battle__player.battle--stagger')).not.toBeNull()
  expect(document.querySelector('.battle__flash')).not.toBeNull()
  expect(document.querySelector('.battle__damage')?.textContent).toBe('-10')
  expect(playerMeter()).toHaveAttribute('aria-valuenow', '80')
  expect(document.querySelector('.battle--attack')).toBeNull()
})

test('enemy blinks when HP reaches 0', () => {
  render(arena({ correct: 6 }))
  expect(enemyMeter()).toHaveAttribute('aria-valuenow', '0')
  expect(document.querySelector('.battle__enemy.battle--weak')).not.toBeNull()
})

test('the winning hit shows the hit animation instead of the weak blink', () => {
  render(arena({ correct: 6, event: { kind: 'attack', seq: 0 } }))
  expect(document.querySelector('.battle__enemy.battle--hit')).not.toBeNull()
  expect(document.querySelector('.battle__enemy.battle--weak')).toBeNull()
})

test('a heal shows the green glow and +HP each time healSeq goes up', () => {
  const { rerender } = render(arena({ healSeq: 0, heal: 25 }))
  expect(document.querySelector('.battle__heal')).toBeNull()
  rerender(arena({ healSeq: 1, heal: 25 }))
  expect(document.querySelector('.battle__heal-num')?.textContent).toBe('+25')
  const first = document.querySelector('.battle__heal')
  rerender(arena({ healSeq: 2, heal: 25 }))
  // あたらしい 演出（はじめから）
  expect(document.querySelector('.battle__heal')).not.toBe(first)
})

test('the enemy HP number is shown when its max HP is given', () => {
  render(arena({ enemyMaxHp: 120, correct: 2, hits: 6 }))
  expect(document.querySelector('.battle__side--enemy .battle__hpnum')?.textContent).toBe('80/120')
})

test('the player HP bar turns red when low', () => {
  render(arena({ playerHp: 10, playerMaxHp: 50 }))
  expect(playerMeter()).toHaveClass('battle__hp--low')
  expect(playerMeter()).toHaveAttribute('aria-valuenow', '20')
})

async function startRead(hash = '#/stages/g1-01/battle', prepare?: (s: Store) => Promise<unknown>) {
  window.location.hash = hash
  const store = await withMonster(await openStore('test-battle-' + Math.random()))
  await prepare?.(store)
  const gradeMap = Object.fromEntries(grade1Fixture.kanji.map((k) => [k.char, 1 as const]))
  render(<App context={makeTestContext(store, { ...NO_STROKES, gradeMap, rng: seededRng(7) })} />)
  await settled()
  const user = userEvent.setup()
  await goWithCompanion(user)
  await screen.findByText(/もんめ/)
  await screen.findAllByRole('meter')
  return { user, store }
}

const targetReading = () => {
  const char = document.querySelector('.sentence-target')!.textContent!
  return grade1Fixture.examples.find((e) => e.char === char)!.targetReading
}

const wrongButton = () =>
  screen.getAllByRole('button').find((b) => b.className.includes('choice') && b.textContent !== targetReading())!

test('plays the attack animation and lowers enemy HP after a correct answer', async () => {
  const { user } = await startRead()
  expect(enemyMeter()).toHaveAttribute('aria-valuenow', '100')
  await user.click(screen.getByRole('button', { name: targetReading() }))
  expect(document.querySelector('.battle--attack')).not.toBeNull()
  // Lv.1 どうし（こうげき 10・たいりょく 100）: 1問で 1/10 へる。敵の HP の 数字も
  expect(enemyMeter()).toHaveAttribute('aria-valuenow', '90')
  expect(hpText('enemy')).toBe('90/100')
  expect(playerMeter()).toHaveAttribute('aria-valuenow', '100')
})

const hpText = (side: 'player' | 'enemy') => document.querySelector(`.battle__side--${side} .battle__hpnum`)?.textContent

test('a wrong answer: the enemy attacks and the player HP goes down by one share', async () => {
  // Lv.1 と 1ステージめの敵 Lv.1 → 100 ÷ (10 × 2.5) = 4回 耐えられる
  const { user } = await startRead()
  expect(hpText('player')).toBe('100/100')
  expect(document.querySelector('.battle__side--enemy .battle__level')?.textContent).toBe('Lv.1')
  await user.click(wrongButton())
  expect(document.querySelector('.battle--stagger')).not.toBeNull()
  expect(document.querySelector('.battle--lunge')).not.toBeNull()
  expect(document.querySelector('.battle__damage')?.textContent).toBe('-25')
  expect(enemyMeter()).toHaveAttribute('aria-valuenow', '100')
  expect(playerMeter()).toHaveAttribute('aria-valuenow', '75')
  expect(hpText('player')).toBe('75/100')
})

test('the second stage enemy (Lv.8) is tougher: more HP, more correct answers needed', async () => {
  // Lv.8 の 敵: たいりょく 100 × 1.04^7 ≈ 132。Lv.1 の こうげき 10 で 14 回 → 上限 13 回
  const { user } = await startRead('#/stages/g1-02/battle', (s) => clearStages(s, 'g1-01'))
  expect(document.querySelector('.battle__side--enemy .battle__level')?.textContent).toBe('Lv.8')
  expect(hpText('enemy')).toBe('132/132')
  await user.click(screen.getByRole('button', { name: targetReading() }))
  expect(enemyMeter()).toHaveAttribute('aria-valuenow', '92')
  expect(hpText('enemy')).toBe('122/132')
})

test('a strong companion has more HP and takes more hits', async () => {
  const { user } = await startRead('#/stages/g1-01/battle', (s) => s.addExp('seiryu', expOfLevel(21)))
  // Lv.21: たいりょく 100 × 1.04^20 ≈ 219。敵 Lv.1 の こうげき 25 → 9回 → 上限 7回
  expect(hpText('player')).toBe('219/219')
  await user.click(wrongButton())
  await waitFor(() => expect(hpText('player')).toBe('188/219'))
  expect(document.querySelector('.battle__damage')?.textContent).toBe('-31')
})

test('keeps the same enemy for the whole test', async () => {
  const { user } = await startRead()
  const name = () => document.querySelector('.battle__side--enemy .battle__name')!.textContent
  const first = name()
  expect(first).toBe('enemy1')
  await user.click(screen.getByRole('button', { name: targetReading() }))
  await user.click(await screen.findByRole('button', { name: 'つぎへ' }))
  expect(name()).toBe(first)
})

test('draws the given battle background behind the arena', () => {
  const { rerender } = render(arena({}))
  expect(document.querySelector('.battle')).not.toHaveClass('battle--scene')
  rerender(arena({ background: 'art/bg/battle-1.webp' }))
  const el = document.querySelector('.battle') as HTMLElement
  expect(el).toHaveClass('battle--scene')
  expect(el.style.backgroundImage).toContain('art/bg/battle-1.webp')
})

test('a stage battle uses the battle background of its grade', async () => {
  window.location.hash = '#/stages/g1-01/battle'
  const store = await withMonster(await openStore('test-battle-bg-' + Math.random()))
  const art = parseArtManifest({
    creatures: [
      ...['seiryu', 'byakko', 'suzaku'].map((sp) => ({ id: sp, name: sp, kind: 'starter', forms: [1, 2, 3].map((n) => `monsters/${sp}-${n}.svg`) })),
      { id: 'g1-01', name: 'enemy1', kind: 'enemy', grade: 1, forms: ['enemies/g1-01.svg'] },
    ],
    fallbackEnemy: { file: 'fallback-enemy.svg', name: 'fallback' },
    areas: { '1': { name: 'そうげん', mapBg: 'bg/map-1.webp', battleBg: 'bg/battle-1.webp' } },
  })
  render(<App context={makeTestContext(store, { ...NO_STROKES, art, rng: seededRng(7) })} />)
  await settled()
  await goWithCompanion(userEvent.setup())
  await screen.findByText(/もんめ/)
  expect((document.querySelector('.battle') as HTMLElement).style.backgroundImage).toContain('art/bg/battle-1.webp')
})