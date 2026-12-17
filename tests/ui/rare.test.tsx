import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test } from 'vitest'
import App from '../../src/App'
import type { Se, SoundEngine } from '../../src/audio/sound'
import { parseArtManifest } from '../../src/core/art'
import type { Species } from '../../src/core/monster'
import { seededRng } from '../../src/core/random'
import { openStore, type Store } from '../../src/storage/db'
import { plainText } from '../../src/core/kanjiText'
import { friendSummary } from '../../src/ui/FriendScene'
import { grade1Fixture } from '../fixtures'
import { clearStages, makeTestContext, settled, withMonster, NO_STROKES } from './testContext'

const gradeMap = Object.fromEntries(grade1Fixture.kanji.map((k) => [k.char, 1 as const]))

const starter = (sp: string) => ({ id: sp, name: sp, kind: 'starter', forms: [1, 2, 3].map((n) => `monsters/${sp}-${n}.svg`) })
const exclusive = (sp: string) => ({
  id: `ex-${sp}-1`,
  name: `rare-${sp}`,
  kind: 'enemy',
  grade: 1,
  exclusiveTo: sp,
  rareGrades: [1],
  forms: [`generated/ex-${sp}-1-1.webp`],
})
const art = parseArtManifest({
  creatures: [
    starter('seiryu'),
    starter('byakko'),
    starter('suzaku'),
    { id: 'g1-01', name: 'enemy1', kind: 'enemy', grade: 1, forms: ['enemies/g1-01.svg'] },
    { id: 'g1-boss', name: 'おにおやぶん', kind: 'boss', grade: 1, forms: ['bosses/g1.svg'] },
    exclusive('seiryu'),
    exclusive('byakko'),
  ],
  fallbackEnemy: { file: 'fallback-enemy.svg', name: 'fallback' },
})

const SCENE_WAIT = { timeout: 9000 }

beforeEach(() => {
  window.location.hash = '#/'
})

/** 問題を作るまでは seededRng、force を入れたらその値を返す */
function controlledRng() {
  const base = seededRng(5)
  const c = { force: null as number | null }
  const rng = () => (c.force === null ? base() : c.force)
  return { rng, c }
}

const newStore = async (species: Species = 'seiryu'): Promise<Store> =>
  withMonster(await openStore('test-rare-' + Math.random()), species)

/** 敵を えらぶ ときの rng を pickRoll にして テストを はじめる */
async function open(store: Store, hash: string, pickRoll: number) {
  window.location.hash = hash
  const played: Se[] = []
  const sound: SoundEngine = { unlock() {}, playBgm() {}, playSe: (s) => played.push(s), apply() {}, setPaused() {} }
  const { rng, c } = controlledRng()
  render(<App context={makeTestContext(store, { ...NO_STROKES, gradeMap, rng, sound, art })} />)
  await settled()
  const user = userEvent.setup()
  const go = await screen.findByRole('button', { name: 'これで いく！' })
  c.force = pickRoll
  await user.click(go)
  await screen.findByText(/もんめ/)
  return { user, played, roll: c }
}

const enemyName = () => document.querySelector('.battle__side--enemy .battle__name')?.textContent
const banner = () => screen.queryByText('レアモンスター あらわる！')

test('a rare exclusive appears for the matching starter: banner, sparkle glow and the rare sound', { timeout: 15000 }, async () => {
  const store = await newStore('seiryu')
  const { played } = await open(store, '#/stages/g1-01/battle', 0.02)
  expect(enemyName()).toBe('rare-seiryu')
  expect(banner()).toBeInTheDocument()
  expect(document.querySelector('.battle')).toHaveClass('battle--rare')
  expect(played).toContain('rare')
  // 出てくる あいだは もんだいに さわれない（1.5秒ほど）
  expect(document.querySelector('.quiz-card')).toHaveAttribute('inert')
  await waitFor(() => expect(banner()).not.toBeInTheDocument(), { timeout: 3000 })
  expect(document.querySelector('.quiz-card')).not.toHaveAttribute('inert')
  // きらきらは 戦いの あいだ ずっと
  expect(document.querySelector('.battle')).toHaveClass('battle--rare')
  expect(played.filter((s) => s === 'rare')).toHaveLength(1)
})

test('another starter never meets that exclusive (its own one appears instead)', { timeout: 15000 }, async () => {
  const store = await newStore('byakko')
  await open(store, '#/stages/g1-01/battle', 0.02)
  expect(enemyName()).toBe('rare-byakko')
})

test('a starter with no exclusive for the grade gets a normal enemy', { timeout: 15000 }, async () => {
  const store = await newStore('suzaku')
  const { played } = await open(store, '#/stages/g1-01/battle', 0.02)
  expect(enemyName()).toBe('enemy1')
  expect(banner()).not.toBeInTheDocument()
  expect(document.querySelector('.battle')).not.toHaveClass('battle--rare')
  expect(played).not.toContain('rare')
  expect(document.querySelector('.quiz-card')).not.toHaveAttribute('inert')
})

test('at 5% or more the normal enemy comes', { timeout: 15000 }, async () => {
  const store = await newStore('seiryu')
  await open(store, '#/stages/g1-01/battle', 0.05)
  expect(enemyName()).toBe('enemy1')
  expect(banner()).not.toBeInTheDocument()
})

test('a boss is never replaced by a rare one', { timeout: 15000 }, async () => {
  const store = await clearStages(await newStore('seiryu'), 'g1-01', 'g1-02')
  const { played } = await open(store, '#/stages/g1-boss/boss', 0)
  expect(enemyName()).toBe('おにおやぶん')
  expect(banner()).not.toBeInTheDocument()
  expect(played).not.toContain('rare')
})

const targetChar = () => document.querySelector('.sentence-target')!.textContent!

test('befriending a rare one says レアモンスターの … and registers it', { timeout: 25000 }, async () => {
  const store = await newStore('seiryu')
  const { user, roll } = await open(store, '#/stages/g1-01/battle', 0.02)
  await waitFor(() => expect(banner()).not.toBeInTheDocument(), { timeout: 3000 })
  // ミスなしで たおせば 100%
  roll.force = 0.99
  while (!screen.queryByRole('heading', { name: 'けっか' })) {
    const reading = grade1Fixture.examples.find((e) => e.char === targetChar())!.targetReading
    await user.click(screen.getByRole('button', { name: reading }))
    await user.click(await screen.findByRole('button', { name: 'つぎへ' }))
  }
  await waitFor(
    () => expect(document.querySelector('.catch-summary')?.textContent).toBe('レアモンスターの rare-seiryuが なかまに なった！'),
    SCENE_WAIT,
  )
  expect(await store.getCreature('ex-seiryu-1')).toMatchObject({ count: 1 })
})

test('friendSummary words a rare repeat too', () => {
  const c = { success: true, first: false, count: 2, bonus: 0, variant: null }
  expect(plainText(friendSummary('x', c, true))).toBe('レアモンスターの xが また なかまに なった！（2ひきめ）')
  expect(plainText(friendSummary('x', { ...c, first: true }, true))).toBe('レアモンスターの xが なかまに なった！')
  expect(plainText(friendSummary('x', { ...c, first: true }))).toBe('xが なかまに なった！')
})

test('an owned exclusive can be taken along and faces right like other caught enemies', { timeout: 15000 }, async () => {
  const store = await newStore('seiryu')
  await store.catchCreature('ex-seiryu-1', 0, 1)
  window.location.hash = '#/stages/g1-01/battle'
  render(<App context={makeTestContext(store, { ...NO_STROKES, gradeMap, art })} />)
  await settled()
  const tile = await screen.findByRole('button', { name: /rare-seiryu/ })
  expect(tile.querySelector('img')).toHaveClass('flip')
})
