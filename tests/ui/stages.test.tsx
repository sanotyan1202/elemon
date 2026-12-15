import { render, screen } from '@testing-library/react'
import { beforeEach, expect, test } from 'vitest'
import App from '../../src/App'
import { parseArtManifest, stageEnemyPool } from '../../src/core/art'
import { parseStages } from '../../src/core/stages'
import { openStore, type Store } from '../../src/storage/db'
import manifestJson from '../../public/art/art-manifest.json'
import stagesJson from '../../public/data/stages.json'

const realStages = parseStages(stagesJson)
import { clearPractice, clearStages, makeTestContext, withMonster } from './testContext'

beforeEach(() => {
  window.location.hash = '#/stages'
})

const newStore = async (): Promise<Store> => withMonster(await openStore('test-stages-' + Math.random()))

const open = (store: Store, availableGrades: (1 | 2)[] = [1]) =>
  render(<App context={makeTestContext(store, { availableGrades })} />)

const LOCKED = 'まえの ステージを クリアすると いけるよ'

test('stage detail shows which battles were won (old 100-point records count) (no kanji list)', async () => {
  const store = await clearStages(await newStore(), 'g1-01')
  await store.recordPractice('g1-02', 5)
  await store.recordStageTest('g1-02', 'read', 100, 1)
  await store.recordStageTest('g1-02', 'write', 80, 2)
  window.location.hash = '#/stages/g1-02'
  open(store)
  expect(await screen.findByRole('link', { name: /じゅんび/ })).toHaveTextContent('さいこう 5/5')
  expect(screen.queryByRole('list', { name: 'このステージの かんじ' })).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: /よみバトル/ })).toHaveTextContent('たおした ★')
  expect(screen.getByRole('link', { name: /かきバトル/ })).toHaveTextContent('まだ たおして いないよ')
  expect(screen.getByRole('link', { name: /かきバトル/ })).not.toHaveTextContent('★')
  expect(screen.queryByText(/てん/)).not.toBeInTheDocument()
  expect(screen.queryByText(/れんしゅう|テスト/)).not.toBeInTheDocument()
  expect(screen.queryByText(LOCKED)).not.toBeInTheDocument()
})

test('before the practice is cleared, the tests cannot be pressed and the detail says how to open them', async () => {
  const store = await clearStages(await newStore(), 'g1-01')
  await store.recordPractice('g1-02', 3)
  window.location.hash = '#/stages/g1-02'
  open(store)
  expect(await screen.findByText('じゅんびを クリアすると ちょうせん できるよ（4もじ いじょう せいこう）')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /じゅんび/ })).toHaveAttribute('href', '#/stages/g1-02/practice')
  expect(screen.getByRole('button', { name: /よみバトル/ })).toBeDisabled()
  expect(screen.getByRole('button', { name: /かきバトル/ })).toBeDisabled()
  expect(screen.queryByRole('link', { name: /バトル/ })).not.toBeInTheDocument()
  expect(screen.queryByText(/じゅんび クリア！/)).not.toBeInTheDocument()
})

test('after the practice is cleared (old records count too), the tests open', async () => {
  const store = await clearStages(await newStore(), 'g1-01')
  // ルールが変わる前の練習の記録（4/5 = 8割）
  await store.recordPractice('g1-02', 4)
  window.location.hash = '#/stages/g1-02'
  open(store)
  expect(await screen.findByText('じゅんび クリア！ バトルに ちょうせん できるよ')).toBeInTheDocument()
  expect(screen.queryByText(/なかまに なりやすさ/)).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: /よみバトル/ })).toHaveAttribute('href', '#/stages/g1-02/read')
  expect(screen.getByRole('link', { name: /かきバトル/ })).toHaveAttribute('href', '#/stages/g1-02/write')
  expect(screen.queryByText(/クリアすると ちょうせん/)).not.toBeInTheDocument()
})

test('the first stage is open from the start', async () => {
  window.location.hash = '#/stages/g1-01'
  open(await newStore())
  expect(await screen.findByRole('link', { name: /じゅんび/ })).toHaveAttribute('href', '#/stages/g1-01/practice')
  expect(screen.queryByText(LOCKED)).not.toBeInTheDocument()
})

test('a locked stage: the detail says to clear the stage before, with no buttons', async () => {
  const store = await newStore()
  await store.recordPractice('g1-02', 5) // じゅんびを してあっても
  window.location.hash = '#/stages/g1-02'
  open(store)
  expect(await screen.findByText(LOCKED)).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'ワールド1（1ねんせい） ステージ 2' })).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: /じゅんび|バトル/ })).not.toBeInTheDocument()
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'ステージへ' })).toHaveAttribute('href', '#/stages')
})

test.each(['practice', 'read', 'write'])('a direct URL to %s of a locked stage goes to the detail with the locked message', async (type) => {
  const store = await clearPractice(await newStore())
  window.location.hash = `#/stages/g1-02/${type}`
  open(store)
  expect(await screen.findByText(LOCKED)).toBeInTheDocument()
  expect(window.location.hash).toBe('#/stages/g1-02')
})

test('each battle shows the enemies that can appear: met ones by picture, the others as silhouettes', async () => {
  const art = parseArtManifest(manifestJson)
  const store = await newStore()
  await store.catchCreature('g1-01', 0, 1)
  window.location.hash = '#/stages/g1-01'
  render(<App context={makeTestContext(store, { art, stages: realStages })} />)
  const read = await screen.findByLabelText('よみバトルで でる てき')
  const write = screen.getByLabelText('かきバトルで でる てき')
  const pool = (t: 'read' | 'write') => stageEnemyPool(art, 1, 0, 8, t).map((c) => c.id)
  // よみ・かき 2〜3 匹ずつで、べつの くみあわせ
  expect(pool('read').slice(0, 2)).toEqual(['g1-01', 'g1-02'])
  expect(pool('write').some((id) => pool('read').includes(id))).toBe(false)
  const imgs = (el: Element) => [...el.querySelectorAll('img')]
  expect(imgs(read)).toHaveLength(pool('read').length)
  expect(imgs(read)[0]).toHaveAttribute('alt', art.byId.get('g1-01')!.name)
  expect(imgs(read)[0]).not.toHaveClass('silhouette')
  expect(imgs(read)[1]).toHaveAttribute('alt', '？？？')
  expect(imgs(read)[1]).toHaveClass('silhouette')
  expect(imgs(write).length).toBeGreaterThanOrEqual(2)
  imgs(write).forEach((img) => expect(img).toHaveClass('silhouette'))
})

test('boss detail has only the challenge button', async () => {
  const store = await clearStages(await newStore(), 'g1-01', 'g1-02')
  window.location.hash = '#/stages/g1-boss'
  open(store)
  expect(await screen.findByRole('link', { name: 'ちょうせん' })).toHaveAttribute('href', '#/stages/g1-boss/boss')
  expect(screen.queryByRole('link', { name: /じゅんび/ })).not.toBeInTheDocument()
})
