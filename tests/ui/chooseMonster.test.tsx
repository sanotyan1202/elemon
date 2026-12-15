import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test } from 'vitest'
import App from '../../src/App'
import { parseArtManifest } from '../../src/core/art'
import { openStore } from '../../src/storage/db'
import { makeTestContext } from './testContext'

beforeEach(() => {
  window.location.hash = '#/'
})

async function setup() {
  const store = await openStore('test-choose-' + Math.random())
  render(<App context={makeTestContext(store, { gradeMap: { 山: 1, 川: 1 } })} />)
  return store
}

test('redirects to the monster choice before a monster is chosen', async () => {
  await setup()
  expect(await screen.findByText('どの なかまに する？')).toBeInTheDocument()
})

const cards = () => screen.getAllByRole('button').filter((b) => b.classList.contains('choose-card'))

test('shows the three starters in their first form with the name above the art, and asks before deciding', async () => {
  await setup()
  await screen.findByText('どの なかまに する？')
  expect(cards()).toHaveLength(3)
  for (const sp of ['seiryu', 'byakko', 'suzaku']) {
    expect(screen.getByRole('img', { name: sp })).toHaveAttribute('src', `art/monsters/${sp}-1.svg`)
    const card = screen.getByRole('button', { name: sp })
    const name = card.querySelector('.choose-name')!
    const img = card.querySelector('img')!
    expect(name.textContent).toBe(sp)
    expect(name.compareDocumentPosition(img) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  }
  expect(screen.queryByText('そだつと こうなる')).not.toBeInTheDocument()
  await userEvent.click(cards()[1])
  expect(screen.getByText('この こに する？ あとから かえられないよ')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'やめる' }))
  expect(screen.queryByText('この こに する？ あとから かえられないよ')).not.toBeInTheDocument()
  expect(screen.getByText('どの なかまに する？')).toBeInTheDocument()
})

test('card and confirm names come from the art manifest', async () => {
  const store = await openStore('test-choose-' + Math.random())
  const art = parseArtManifest({
    creatures: [
      { id: 'seiryu', name: 'アオリュウ', kind: 'starter', forms: [1, 2, 3].map((n) => `monsters/seiryu-${n}.svg`) },
      { id: 'byakko', name: 'byakko', kind: 'starter', forms: [1, 2, 3].map((n) => `monsters/byakko-${n}.svg`) },
      { id: 'suzaku', name: 'suzaku', kind: 'starter', forms: [1, 2, 3].map((n) => `monsters/suzaku-${n}.svg`) },
    ],
    fallbackEnemy: { file: 'fallback-enemy.svg', name: 'fallback' },
  })
  render(<App context={makeTestContext(store, { art })} />)
  await screen.findByText('どの なかまに する？')
  const card = screen.getByRole('button', { name: 'アオリュウ' })
  expect(card).toHaveTextContent('アオリュウ')
  expect(screen.queryByText(/青竜/)).not.toBeInTheDocument()
  await userEvent.click(card)
  expect(screen.getByText('アオリュウ', { selector: '.confirm-name' })).toBeInTheDocument()
})

test('a quick double tap on a card does not choose the monster', async () => {
  const store = await setup()
  await screen.findByText('どの なかまに する？')
  await userEvent.click(cards()[1])
  await userEvent.click(screen.getByRole('button', { name: 'きめる' }))
  await new Promise((r) => setTimeout(r, 100))
  expect(await store.getMonster()).toBeNull()
  expect(screen.getByText('この こに する？ あとから かえられないよ')).toBeInTheDocument()
})

test('chooses a monster that starts from 0 exp even with existing records', async () => {
  const store = await openStore('test-choose-' + Math.random())
  await store.recordAnswer('山:read', '山', 'read', true, 10)
  await store.recordAnswer('山:write', '山', 'write', true, 11)
  render(<App context={makeTestContext(store, { gradeMap: { 山: 1, 川: 1 } })} />)
  await screen.findByText('どの なかまに する？')
  await userEvent.click(cards()[2])
  await new Promise((r) => setTimeout(r, 450))
  await userEvent.click(screen.getByRole('button', { name: 'きめる' }))
  expect(await screen.findByRole('link', { name: 'ステージ' })).toBeInTheDocument()
  const profile = await store.getMonster()
  expect(profile).toMatchObject({ species: 'suzaku', exp: 0 })
})

test('opening /choose after choosing goes home', async () => {
  const store = await openStore('test-choose-' + Math.random())
  await store.chooseMonster('byakko', 1)
  window.location.hash = '#/choose'
  render(<App context={makeTestContext(store)} />)
  expect(await screen.findByRole('link', { name: 'ステージ' })).toBeInTheDocument()
})
