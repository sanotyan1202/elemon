import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test } from 'vitest'
import App from '../../src/App'
import type { SoundEngine } from '../../src/audio/sound'
import { seededRng } from '../../src/core/random'
import { openStore } from '../../src/storage/db'
import { grade1Fixture } from '../fixtures'
import { goWithCompanion, makeTestContext, settled, withMonster } from './testContext'

function recorder() {
  const log: string[] = []
  const sound: SoundEngine = {
    unlock: () => log.push('unlock'),
    playBgm: (b) => log.push('bgm:' + b),
    playSe: (s) => log.push('se:' + s),
    apply: () => log.push('apply'),
    setPaused: () => {},
  }
  return { log, sound }
}

const gradeMap = Object.fromEntries(grade1Fixture.kanji.map((k) => [k.char, 1 as const]))

async function setup() {
  window.location.hash = '#/'
  const store = await withMonster(await openStore('test-sound-' + Math.random()))
  const { log, sound } = recorder()
  render(<App context={makeTestContext(store, { gradeMap, rng: seededRng(7), sound })} />)
  await settled()
  return { log, user: userEvent.setup() }
}

test('plays correct and attack after a right answer in the reading test', async () => {
  const { log, user } = await setup()
  await user.click(screen.getByRole('link', { name: 'がくねんテスト' }))
  await user.click(screen.getByRole('link', { name: '1ねん' }))
  await user.click(screen.getByRole('link', { name: 'よみ' }))
  await goWithCompanion(user)
  await screen.findByText(/もんめ/)
  expect(log).toContain('bgm:battle')
  const char = document.querySelector('.sentence-target')!.textContent!
  const ex = grade1Fixture.examples.find((e) => e.char === char)!
  await user.click(screen.getByRole('button', { name: ex.targetReading }))
  await waitFor(() => expect(log).toContain('se:attack'))
  const seq = log.filter((l) => l.startsWith('se:') && l !== 'se:tap')
  expect(seq).toEqual(['se:correct', 'se:attack'])
  expect(log).toContain('se:tap')
})

test('plays wrong and enemyAttack after a wrong answer', async () => {
  const { log, user } = await setup()
  await user.click(screen.getByRole('link', { name: 'がくねんテスト' }))
  await user.click(screen.getByRole('link', { name: '1ねん' }))
  await user.click(screen.getByRole('link', { name: 'よみ' }))
  await goWithCompanion(user)
  await screen.findByText(/もんめ/)
  const char = document.querySelector('.sentence-target')!.textContent!
  const ex = grade1Fixture.examples.find((e) => e.char === char)!
  const wrong = screen
    .getAllByRole('button')
    .find((b) => b.classList.contains('choice') && b.textContent !== ex.targetReading)!
  await user.click(wrong)
  await waitFor(() => expect(log).toContain('se:enemyAttack'))
  expect(log.filter((l) => l.startsWith('se:') && l !== 'se:tap')).toEqual(['se:wrong', 'se:enemyAttack'])
})

test('plays the home BGM on the home screen', async () => {
  const { log } = await setup()
  expect(log).toContain('bgm:home')
  expect(log).toContain('apply')
})
