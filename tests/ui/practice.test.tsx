import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import App from '../../src/App'
import { seededRng } from '../../src/core/random'
import { openStore } from '../../src/storage/db'
import type { AppContextValue } from '../../src/ui/AppContext'
import { grade1Fixture } from '../fixtures'
import { makeTestContext, settled, strokeFixture, withMonster } from './testContext'

const gradeMap = Object.fromEntries(grade1Fixture.kanji.map((k) => [k.char, 1 as const]))

async function setup(hash = '#/') {
  window.location.hash = hash
  const store = await withMonster(await openStore('test-practice-' + Math.random()))
  render(<App context={makeTestContext(store, { gradeMap, rng: seededRng(7) })} />)
  await settled()
  return userEvent.setup()
}

test('1ねんを選ぶと10字すべてがリンクで並ぶ', async () => {
  const user = await setup()
  await user.click(screen.getByRole('link', { name: 'じゆうれんしゅう' }))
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

test('送り仮名つきの読みは あ（がる） と表示される', async () => {
  window.location.hash = '#/practice/1/%E4%B8%8A'
  const store = await withMonster(await openStore('test-practice-' + Math.random()))
  const data = {
    grade: 1 as const,
    kanji: [{ char: '上', grade: 1 as const, readings: ['うえ', 'あ.がる'], strokeCount: 3 }],
    examples: [],
  }
  render(<App context={makeTestContext(store, { loadGrade: async () => data, gradeMap: { 上: 1 }, rng: seededRng(7) })} />)
  await settled()
  expect(await screen.findByText('あ（がる）', { selector: 'li' })).toBeInTheDocument()
  expect(screen.getByText('うえ', { selector: 'li' })).toBeInTheDocument()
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

describe('なぞり書き', () => {
  beforeEach(() => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
      () => ({ left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect,
    )
  })
  afterEach(() => vi.restoreAllMocks())

  const SAN = '#/practice/1/%E4%B8%89'
  const area = () => screen.getByRole('img', { name: 'かく ところ' })
  const drawStroke = (pts: readonly (readonly [number, number])[]) => {
    const at = (p: readonly [number, number]) => ({ pointerId: 1, clientX: p[0] * 100, clientY: p[1] * 100 })
    fireEvent.pointerDown(area(), at(pts[0]))
    pts.slice(1, -1).forEach((p) => fireEvent.pointerMove(area(), at(p)))
    fireEvent.pointerUp(area(), at(pts[pts.length - 1]))
  }
  const drawModel = (char: string) => strokeFixture[char].pts.forEach((s) => drawStroke(s))
  const guidePaths = () => document.querySelectorAll('.hw-pad__guide path, .tp__guide')

  async function setupTracing(hash = SAN, over: Partial<AppContextValue> = {}) {
    window.location.hash = hash
    const store = await withMonster(await openStore('test-practice-' + Math.random()))
    render(<App context={makeTestContext(store, { gradeMap, rng: seededRng(7), ...over })} />)
    await settled()
    await screen.findByText('かいて みよう', { selector: 'h2' })
    return { store, user: userEvent.setup() }
  }

  const noGuide = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole('button', { name: 'てほん なし' }))
  }

  test('てほん あり は書き順なぞり: 手本どおり3画で 〇、store には何も書かない', async () => {
    const { store, user } = await setupTracing()
    await screen.findByRole('img', { name: 'かく ところ' })
    expect(guidePaths()).toHaveLength(3)
    expect(document.querySelector('.tp__next')).not.toBeNull()
    expect(screen.queryByRole('button', { name: 'こたえあわせ' })).toBeNull()
    drawModel('三')
    expect(screen.getByText('〇 できた！')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'もういちど' })).toBeInTheDocument()
    expect(await store.allStats()).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'もういちど' }))
    expect(screen.queryByText('〇 できた！')).toBeNull()
    expect(guidePaths()).toHaveLength(3)
  })

  test('まちがいがあると ✕ まちがいが あったよ', async () => {
    await setupTracing()
    await screen.findByRole('img', { name: 'かく ところ' })
    drawStroke([[0.5, 0.1], [0.5, 0.5], [0.5, 0.9]])
    drawModel('三')
    expect(screen.getByText('✕ まちがいが あったよ')).toBeInTheDocument()
    expect(screen.queryByText('〇 できた！')).toBeNull()
  })

  test('てほん なし は今までどおり こたえあわせ で判定する', async () => {
    const { user } = await setupTracing()
    await screen.findByRole('img', { name: 'かく ところ' })
    await noGuide(user)
    drawStroke(strokeFixture['三'].pts[0] as never)
    await user.click(screen.getByRole('button', { name: 'こたえあわせ' }))
    expect(screen.getByText('✕ もういちど')).toBeInTheDocument()
    expect(screen.getByText('かくすうが ちがうよ（てほんは 3かく）')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'もういちど' }))
    expect(await screen.findByRole('img', { name: 'かく ところ' })).toBeInTheDocument()
    expect(screen.getByText('0かく')).toBeInTheDocument()
    drawModel('三')
    await user.click(screen.getByRole('button', { name: 'こたえあわせ' }))
    expect(screen.getByText('〇 できた！')).toBeInTheDocument()
  })

  test('てほん なし でずれた画があると あかい せんが ずれているよ、小さすぎると おおきく', async () => {
    const { user } = await setupTracing()
    await screen.findByRole('img', { name: 'かく ところ' })
    await noGuide(user)
    drawStroke([[0.5, 0.1], [0.5, 0.9]])
    drawStroke(strokeFixture['三'].pts[1] as never)
    drawStroke(strokeFixture['三'].pts[2] as never)
    await user.click(screen.getByRole('button', { name: 'こたえあわせ' }))
    expect(screen.getByText('あかい せんが ずれているよ')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'もういちど' }))
    ;[0, 1, 2].forEach((i) => drawStroke([[0.5, 0.5 + i * 0.01], [0.52, 0.5 + i * 0.01]]))
    await user.click(screen.getByRole('button', { name: 'こたえあわせ' }))
    expect(screen.getByText('もっと おおきく かこう')).toBeInTheDocument()
  })

  test('てほん なし で手本が消え、てほん あり で戻る', async () => {
    const { user } = await setupTracing()
    await screen.findByRole('img', { name: 'かく ところ' })
    expect(screen.getByRole('button', { name: 'てほん あり' })).toHaveAttribute('aria-pressed', 'true')
    await noGuide(user)
    expect(guidePaths()).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'てほん なし' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: 'てほん あり' }))
    expect(guidePaths()).toHaveLength(3)
  })

  test('つぎへ移動すると なぞりの状態が消える', async () => {
    const { user } = await setupTracing()
    await screen.findByRole('img', { name: 'かく ところ' })
    drawModel('三')
    expect(screen.getByText('〇 できた！')).toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'つぎ' }))
    await screen.findByText('かいて みよう')
    expect(screen.queryByText('〇 できた！')).toBeNull()
  })

  test('線データが無い字は じゅんびちゅう で枠は出ず、読みは見える', async () => {
    const { 三: _omit, ...rest } = strokeFixture
    await setupTracing(SAN, { loadStrokes: async () => rest })
    expect(await screen.findByText('かく れんしゅうは じゅんびちゅう')).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: 'かく ところ' })).toBeNull()
    expect(screen.getByText('さん')).toBeInTheDocument()
  })

  test('線データの読み込み失敗でも じゅんびちゅう', async () => {
    await setupTracing(SAN, { loadStrokes: async () => { throw new Error('x') } })
    expect(await screen.findByText('かく れんしゅうは じゅんびちゅう')).toBeInTheDocument()
    expect(screen.getByText('さん')).toBeInTheDocument()
  })
})

test('quiz-exclude readings (extraReadings) are shown after the normal readings', async () => {
  window.location.hash = '#/practice/1/%E4%B8%80'
  const store = await withMonster(await openStore('test-practice-' + Math.random()))
  const data = {
    grade: 1 as const,
    kanji: [{ char: '一', grade: 1 as const, readings: ['いち', 'ひと'], extraReadings: ['いつ'], strokeCount: 1 }],
    examples: [],
  }
  render(<App context={makeTestContext(store, { loadGrade: async () => data, gradeMap: { 一: 1 }, rng: seededRng(7) })} />)
  await settled()
  await screen.findByText('いつ', { selector: 'li' })
  expect([...document.querySelectorAll('.readings li')].map((li) => li.textContent)).toEqual(['いち', 'ひと', 'いつ'])
})
