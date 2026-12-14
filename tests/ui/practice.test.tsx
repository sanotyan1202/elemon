import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test } from 'vitest'
import App from '../../src/App'
import { seededRng } from '../../src/core/random'
import { openStore } from '../../src/storage/db'
import { grade1Fixture } from '../fixtures'
import { makeTestContext } from './testContext'

const gradeMap = Object.fromEntries(grade1Fixture.kanji.map((k) => [k.char, 1 as const]))

async function setup(hash = '#/') {
  window.location.hash = hash
  const store = await openStore('test-practice-' + Math.random())
  render(<App context={makeTestContext(store, { gradeMap, rng: seededRng(7) })} />)
  return userEvent.setup()
}

test('1ねんを選ぶと10字すべてがリンクで並ぶ', async () => {
  const user = await setup()
  await user.click(screen.getByRole('link', { name: 'れんしゅう' }))
  await user.click(screen.getByRole('link', { name: '1ねん' }))
  for (const k of grade1Fixture.kanji) {
    expect(await screen.findByRole('link', { name: k.char })).toBeInTheDocument()
  }
  expect(screen.getAllByRole('link').filter((a) => /^#\/practice\/1\/.+/.test(a.getAttribute('href') ?? ''))).toHaveLength(10)
})

test('三を開くと読みと例文が出る', async () => {
  const user = await setup('#/practice/1')
  await user.click(await screen.findByRole('link', { name: '三' }))
  expect(await screen.findByText('さん')).toBeInTheDocument()
  expect(screen.getByText('み')).toBeInTheDocument()
  expect(document.querySelector('.sentence-target')!.textContent).toBe('三')
  expect(document.querySelector('.sentence')!.textContent).toContain('にんであそぶ')
})

test('まえ・つぎで移動でき 端では押せない', async () => {
  const user = await setup('#/practice/1/%E4%B8%80')
  const prev = await screen.findByText('まえ')
  expect(prev.closest('button')).toBeDisabled()
  await user.click(screen.getByRole('link', { name: 'つぎ' }))
  expect(await screen.findByText('ふた', { selector: 'li' })).toBeInTheDocument()
})

test('最後の漢字で つぎ は押せない', async () => {
  await setup('#/practice/1/%E5%8D%81')
  const next = await screen.findByText('つぎ')
  expect(next.closest('button')).toBeDisabled()
  expect(screen.queryByRole('link', { name: 'つぎ' })).toBeNull()
})

test('不正な学年や知らない漢字は戻る', async () => {
  await setup('#/practice/9')
  expect(await screen.findByText(/なんねんせい/)).toBeInTheDocument()
})

test('知らない漢字は一覧へ戻る', async () => {
  await setup('#/practice/1/%E7%8C%AB')
  expect(await screen.findByRole('link', { name: '三' })).toBeInTheDocument()
})
