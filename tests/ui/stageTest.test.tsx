import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expOfLevel } from '../../src/core/growth'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import App from '../../src/App'
import type { Se, SoundEngine } from '../../src/audio/sound'
import { seededRng } from '../../src/core/random'
import { questionId, type GradeData } from '../../src/core/types'
import { openStore, type Store } from '../../src/storage/db'
import { grade1Fixture } from '../fixtures'
import { clearStages, goWithCompanion, makeTestContext, settled, strokeFixture, withMonster } from './testContext'

const gradeMap = Object.fromEntries(grade1Fixture.kanji.map((k) => [k.char, 1 as const]))

beforeEach(() => {
  window.location.hash = '#/'
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    () => ({ left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect,
  )
})
afterEach(() => vi.restoreAllMocks())

const newStore = async (): Promise<Store> => withMonster(await openStore('test-stagetest-' + Math.random()))

const BATTLE = '#/stages/g1-01/battle'

async function open(store: Store, hash = BATTLE, data: GradeData = grade1Fixture) {
  window.location.hash = hash
  const played: Se[] = []
  const sound: SoundEngine = {
    unlock() {},
    playBgm() {},
    playSe: (s) => played.push(s),
    apply() {},
    setPaused() {},
  }
  render(
    <App
      context={makeTestContext(store, {
        loadGrade: async () => data,
        loadStrokes: async () => strokeFixture,
        gradeMap,
        rng: seededRng(5),
        sound,
      })}
    />,
  )
  await settled()
  const user = userEvent.setup()
  await goWithCompanion(user)
  await screen.findByText(/もんめ/)
  return { played, user }
}

type Kind = 'read' | 'write'

const targetChar = (): string => {
  const target = document.querySelector('.sentence-target')
  if (target) return target.textContent!
  const blank = document.querySelector('.sentence-blank')!.textContent!
  return grade1Fixture.examples.find((e) => `（${e.targetReading}）` === blank)!.char
}

/** いまの 問題の 種類（よみは 選択肢、かきは かく ところ） */
const kind = (): Kind => (document.querySelector('.choices') ? 'read' : 'write')

const area = () => screen.getByRole('img', { name: 'かく ところ' })
const drawStroke = (pts: readonly (readonly [number, number])[]) => {
  const at = (p: readonly [number, number]) => ({ pointerId: 1, clientX: p[0] * 100, clientY: p[1] * 100 })
  fireEvent.pointerDown(area(), at(pts[0]))
  pts.slice(1, -1).forEach((p) => fireEvent.pointerMove(area(), at(p)))
  fireEvent.pointerUp(area(), at(pts[pts.length - 1]))
}

/** なぞり練習を おえて、練習が きえるまで まつ。clean なら まちがえずに なぞる（回復） */
async function traceHeal(char: string, clean: boolean) {
  if (!clean) drawStroke([[0.05, 0.95], [0.1, 0.9]])
  strokeFixture[char].pts.forEach((s) => drawStroke(s))
  await waitFor(() => expect(document.querySelector('.heal-practice')).toBeNull(), { timeout: 3000 })
}

/**
 * いまの 問題に 答える（よみ・かき どちらでも）。next なら つぎへ も おす。
 * かきを まちがえたら なぞり練習を 1本 まちがえて おえる（回復しない）。答えた 問題の 種類を かえす
 */
async function answer(user: ReturnType<typeof userEvent.setup>, correct: boolean, next = true): Promise<Kind> {
  const char = targetChar()
  const k = kind()
  if (k === 'read') {
    const reading = grade1Fixture.examples.find((e) => e.char === char)!.targetReading
    const btn = correct
      ? screen.getByRole('button', { name: reading })
      : screen.getAllByRole('button').find((b) => b.className.includes('choice') && b.textContent !== reading)!
    await user.click(btn)
  } else {
    const pts = correct ? strokeFixture[char].pts : [[[0.1, 0.9], [0.9, 0.1]] as const]
    pts.forEach((s) => drawStroke(s))
    await user.click(screen.getByRole('button', { name: 'こたえあわせ' }))
  }
  if (!next) return k
  await user.click(await screen.findByRole('button', { name: 'つぎへ' }))
  if (k === 'write' && !correct && document.querySelector('.heal-practice')) await traceHeal(char, false)
  return k
}

/** 結果画面が 出るまで せいかいしつづける。正解した 問題の 種類を かえす */
async function defeat(user: ReturnType<typeof userEvent.setup>): Promise<Kind[]> {
  const kinds: Kind[] = []
  while (!screen.queryByRole('heading', { name: 'けっか' }) && kinds.length < 40) kinds.push(await answer(user, true))
  return kinds
}

/** 1年の 1問正解の 経験値: よみ 5、かき 6（1.2 倍 切り上げ） */
const expOf = (kinds: Kind[]) => kinds.reduce((s, k) => s + (k === 'read' ? 5 : 6), 0)

/** 経験値を入れておく */
const seedExp = async (store: Store, exp: number) => {
  await store.addExp((await store.getCompanion())!, exp)
}

/**
 * 敵を たおすまで せいかいする回数。1年の さいしょの ステージ（Lv.1）に Lv.1 の ふつうの子
 * （どちらも こうげき 10・たいりょく 100）: 100 ÷ 10 = 10 回。耐えられる ミスは 100 ÷ 25 = 4 回
 */
const HITS = 10

test('the stage battle mixes reading and writing: each kanji once as each, alternating, never the same kanji twice in a row', async () => {
  const store = await newStore()
  const { user, played } = await open(store)
  // ステージの バトルは ぜんぶの 数を 出さない
  expect(screen.getByText('1 もんめ')).toBeInTheDocument()
  const seen: { char: string; kind: Kind }[] = []
  for (let i = 0; i < HITS; i++) {
    const k = kind()
    // いまの 問題の 種類を 見せる
    expect(document.querySelector('.q-kind')?.textContent).toBe(k === 'read' ? 'よみ' : 'かき')
    expect(document.querySelector('.quiz-card')).toHaveClass(`quiz-card--${k}`)
    seen.push({ char: targetChar(), kind: k })
    await answer(user, true)
  }
  const chars = ['一', '二', '三', '四', '五']
  // 5字 × よみ・かき = 10問（半分ずつ）
  expect(seen.filter((s) => s.kind === 'read').map((s) => s.char).sort()).toEqual([...chars].sort())
  expect(seen.filter((s) => s.kind === 'write').map((s) => s.char).sort()).toEqual([...chars].sort())
  // よみと かきが こうごに（同じ 種類が 2つ つづかない）。同じ字も つづかない
  seen.forEach((s, i) => {
    if (i === 0) return
    expect(s.kind).not.toBe(seen[i - 1].kind)
    expect(s.char).not.toBe(seen[i - 1].char)
  })

  // たおすと クリア。bestRead・bestWrite の 両方が 100
  expect(await screen.findByText('ステージクリア！')).toBeInTheDocument()
  expect(screen.getByText('せいかい 10もん / 10もん')).toBeInTheDocument()
  // 経験値は 問題ごと: よみ 5 × 5 ＋ かき 6 × 5 ＋ 初クリア 50
  expect(screen.getByText('＋105 けいけんち')).toBeInTheDocument()
  await waitFor(() => expect(played).toContain('stageClear'))
  expect((await store.getMonster())?.exp).toBe(105)
  const p = (await store.getStageProgress(['g1-01'])).get('g1-01')
  expect(p).toMatchObject({ bestRead: 100, bestWrite: 100, bestPractice: 0 })
  expect(p?.clearedAt).not.toBeNull()
  // 記録は 1件（type は 'read' のまま。問題ごとの 種類は questionId の うしろ）
  const records = await store.listTestRecords()
  expect(records).toHaveLength(1)
  expect(records[0]).toMatchObject({ kind: 'stage', stageId: 'g1-01', grade: 1, type: 'read', score: 10, max: 10 })
  expect(records[0].items.filter((x) => x.questionId.endsWith(':read'))).toHaveLength(5)
  expect(records[0].items.filter((x) => x.questionId.endsWith(':write'))).toHaveLength(5)
  // 答えは それぞれの 種類で 苦手度に 記録する
  const stats = await store.allStats()
  expect(stats.filter((s) => s.type === 'read')).toHaveLength(5)
  expect(stats.filter((s) => s.type === 'write')).toHaveLength(5)
  // もどる先は マップ
  expect(screen.getByRole('link', { name: 'ステージへ' })).toHaveAttribute('href', '#/stages')
})

test('a miss does not end the battle: the missed question comes back after the round', async () => {
  const store = await newStore()
  const { user } = await open(store)
  expect(await screen.findByRole('meter', { name: 'てきの たいりょく' })).toHaveAttribute('aria-valuenow', '100')
  const missed = { char: targetChar(), kind: kind() }
  await answer(user, false)
  for (let i = 0; i < 4; i++) await answer(user, true)
  // 1/10 ずつ へる。HP の 数字も（たいりょく 100、こうげき 10）
  expect(screen.getByRole('meter', { name: 'てきの たいりょく' })).toHaveAttribute('aria-valuenow', '60')
  expect(screen.getByText('60/100')).toBeInTheDocument()
  // こちらは 1回 うけた（100 − 25）
  expect(screen.getByText('75/100')).toBeInTheDocument()
  // 1巡（10問）の あとに まちがえた 問題
  for (let i = 0; i < 5; i++) await answer(user, true)
  expect(screen.getByText('11 もんめ')).toBeInTheDocument()
  expect({ char: targetChar(), kind: kind() }).toEqual(missed)
  await defeat(user)
  expect(await screen.findByText(/^(たおした！|クリア！)$/)).toBeInTheDocument()
  expect(screen.getByText('せいかい 10もん / 11もん')).toBeInTheDocument()
})

test('a wrong writing question is followed by the tracing heal; a wrong reading question is not', async () => {
  const store = await newStore()
  const { user } = await open(store)
  while (kind() !== 'read') await answer(user, true)
  await answer(user, false)
  expect(document.querySelector('.heal-practice')).toBeNull()
  expect(screen.getByText('75/100')).toBeInTheDocument()
  // つぎは かき（こうご）
  expect(kind()).toBe('write')
  const ex = targetChar()
  const n = Number(/(\d+) もんめ/.exec(document.querySelector('.progress')!.textContent!)![1])
  await answer(user, false, false)
  await user.click(await screen.findByRole('button', { name: 'つぎへ' }))
  expect(screen.getByText('50/100')).toBeInTheDocument()
  // 回復は 敵の こうげき（25）の 半分
  expect(screen.getByText(/を なぞって かいふく！（まちがえずに なぞると HP \+13）/)).toBeInTheDocument()
  expect(document.querySelector('.heal-practice__char')?.textContent).toBe(ex)
  // なぞり練習の あいだは 種類を 出さない
  expect(document.querySelector('.q-kind')).toBeNull()
  await traceHeal(ex, true)
  expect(await screen.findByText(`${n + 1} もんめ`)).toBeInTheDocument()
  // HP が 半分 もどる（100 × (1 − 1.5 ÷ 4) = 63）
  expect(document.querySelector('.battle__side--player .battle__hpnum')?.textContent).toBe('63/100')
  // 練習は 答えに 数えない
  const answered = await store.allStats()
  expect(answered.reduce((s, x) => s + x.right + x.wrong, 0)).toBe(n)
})

test('7 correct answers are enough when the companion is 10+ levels above the enemy', async () => {
  const store = await newStore()
  await seedExp(store, expOfLevel(11)) // Lv.11、敵は Lv.1
  const { user } = await open(store)
  await answer(user, true)
  expect(screen.getByRole('meter', { name: 'てきの たいりょく' })).toHaveAttribute('aria-valuenow', '86')
  for (let i = 0; i < 6; i++) await answer(user, true)
  expect(await screen.findByText('せいかい 7もん / 7もん')).toBeInTheDocument()
})

test('a stage where only the old reading battle was won is cleared by winning the mixed battle', async () => {
  const store = await newStore()
  await store.recordStageTest('g1-01', 'read', 100, 1)
  const { user } = await open(store)
  const kinds = await defeat(user)
  expect(await screen.findByText('ステージクリア！')).toBeInTheDocument()
  expect(screen.getByText(`＋${expOf(kinds) + 50} けいけんち`)).toBeInTheDocument()
  expect((await store.getStageProgress(['g1-01'])).get('g1-01')).toMatchObject({ bestRead: 100, bestWrite: 100 })
})

test('a cleared stage gives only 50% of the exp (rounded up) and stays cleared', async () => {
  const store = await clearStages(await newStore(), 'g1-01')
  const clearedAt = (await store.getStageProgress(['g1-01'])).get('g1-01')?.clearedAt
  const { user, played } = await open(store)
  const kinds = await defeat(user)
  expect(kinds).toHaveLength(HITS)
  // よみ 5 × 5 ＋ かき 6 × 5 = 55 → 50% で 28（Lv.1 どうしなので レベルの差は なし）
  expect(await screen.findByText('＋28 けいけんち')).toBeInTheDocument()
  expect(screen.queryByText('ステージクリア！')).not.toBeInTheDocument()
  expect(played).not.toContain('stageClear')
  expect((await store.getMonster())?.exp).toBe(28)
  expect((await store.getStageProgress(['g1-01'])).get('g1-01')?.clearedAt).toBe(clearedAt)
})

test('the run that first clears the stage is full; the next runs are 50%', async () => {
  const store = await newStore()
  const first = await open(store)
  await defeat(first.user)
  expect(await screen.findByText('＋105 けいけんち')).toBeInTheDocument()
  await first.user.click(screen.getByRole('button', { name: 'もういちど' }))
  await goWithCompanion(first.user)
  await screen.findByText('1 もんめ')
  const kinds = await defeat(first.user)
  // 1回目で Lv.2 に なったので、Lv.1 の 敵とは 1 つ 差（0.95 倍）× 50%
  const repeat = Math.ceil(expOf(kinds) * 0.95 * 0.5 - 1e-9)
  expect(await screen.findByText(`＋${repeat} けいけんち`)).toBeInTheDocument()
  await waitFor(async () => expect((await store.getMonster())?.exp).toBe(105 + repeat))
})

test('a KO is not a defeat: the bests stay below 100 and the exp is only for the correct answers', async () => {
  const store = await newStore()
  const { user } = await open(store)
  const kinds = [await answer(user, true), await answer(user, true)]
  // Lv.1 どうし: 4 回 まちがえると やられる
  for (let i = 0; i < 3; i++) await answer(user, false)
  await answer(user, false, false)
  await screen.findByRole('heading', { name: 'けっか' }, { timeout: 3000 })
  expect(screen.getByText('やられた…')).toBeInTheDocument()
  expect(await screen.findByText(`＋${expOf(kinds)} けいけんち`)).toBeInTheDocument()
  expect(screen.getByText('せいかい 2もん / 6もん')).toBeInTheDocument()
  const p = (await store.getStageProgress(['g1-01'])).get('g1-01')
  expect(p).toMatchObject({ bestRead: 0, bestWrite: 0, clearedAt: null })
})

test('no じゅんび is needed: a new stage starts the battle right away', async () => {
  const store = await newStore()
  const { user } = await open(store)
  expect(screen.getByText('1 もんめ')).toBeInTheDocument()
  await answer(user, true)
  expect(screen.queryByText(/じゅんび/)).not.toBeInTheDocument()
})

test('shows level up and evolution from exp before and after', async () => {
  const store = await newStore()
  await seedExp(store, expOfLevel(10) - 50)
  const { user, played } = await open(store)
  // Lv.9（こうげき 13.7）なので 8 回で たおせる
  const kinds = await defeat(user)
  expect(kinds).toHaveLength(8)
  expect(await screen.findByText('ステージクリア！')).toBeInTheDocument()
  expect(screen.getByText('レベルアップ！ Lv.9 → Lv.10')).toBeInTheDocument()
  expect(await screen.findByText('seiryuが しんかした！', undefined, { timeout: 4000 })).toBeInTheDocument()
  await waitFor(() => expect(played).toEqual(expect.arrayContaining(['stageClear', 'levelUp', 'evolve'])), { timeout: 4000 })
  // ステージクリア → レベルアップ → 進化 の順
  expect(played.filter((s) => ['stageClear', 'levelUp', 'evolve'].includes(s))).toEqual(['stageClear', 'levelUp', 'evolve'])
  // Lv.9 の さいご ＋ (8問（よみ 4・かき 4）＋ 初クリア 50) × 0.6（Lv.9 と 敵 Lv.1 で 8 つ 下）
  expect((await store.getMonster())?.exp).toBe(expOfLevel(10) - 50 + Math.ceil((expOf(kinds) + 50) * 0.6 - 1e-9))
})

test('records the stage battle only after every answer is written', async () => {
  const real = await newStore()
  const answeredAtRecord: number[] = []
  const slow: Store = {
    ...real,
    recordAnswer: (...args) => new Promise((resolve) => setTimeout(() => resolve(real.recordAnswer(...args)), 50)),
    recordStageBattle: async (...args) => {
      answeredAtRecord.push((await real.allStats()).length)
      return real.recordStageBattle(...args)
    },
  }
  const { user } = await open(slow)
  await defeat(user)
  expect(await screen.findByText('せいかい 10もん / 10もん')).toBeInTheDocument()
  // 5字 × よみ・かき
  await waitFor(() => expect(answeredAtRecord).toEqual([10]))
})

test('still shows the stage clear when reading the progress afterwards fails', async () => {
  const real = await newStore()
  let recorded = false
  const flaky: Store = {
    ...real,
    recordStageBattle: async (...args) => {
      const r = await real.recordStageBattle(...args)
      recorded = true
      return r
    },
    getStageProgress: (ids) => (recorded ? Promise.reject(new Error('boom')) : real.getStageProgress(ids)),
  }
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const { user } = await open(flaky)
  await defeat(user)
  expect(await screen.findByText('ステージクリア！')).toBeInTheDocument()
  expect(screen.getByText('＋105 けいけんち')).toBeInTheDocument()
  expect(screen.queryByText(/つぎは/)).not.toBeInTheDocument()
  expect((await real.getMonster())?.exp).toBe(105)
})

test('a kanji with no stroke data is asked only as reading', async () => {
  const { 一: _omit, ...rest } = strokeFixture
  const store = await newStore()
  window.location.hash = BATTLE
  render(<App context={makeTestContext(store, { loadStrokes: async () => rest, gradeMap, rng: seededRng(5) })} />)
  await settled()
  const user = userEvent.setup()
  await goWithCompanion(user)
  await screen.findByText(/もんめ/)
  const seen: string[] = []
  for (let i = 0; i < 9; i++) {
    seen.push(`${targetChar()}:${kind()}`)
    await answer(user, true)
  }
  expect(seen).toContain('一:read')
  expect(seen).not.toContain('一:write')
  expect(seen.filter((s) => s.endsWith(':write'))).toHaveLength(4)
})

test('the old grade test URLs are gone', async () => {
  const store = await newStore()
  for (const hash of ['#/test', '#/test/1/read', '#/practice', '#/practice/1/%E4%B8%80']) {
    window.location.hash = hash
    const { unmount } = render(<App context={makeTestContext(store, { gradeMap })} />)
    expect(await screen.findByText('ページが ないよ')).toBeInTheDocument()
    unmount()
  }
})

test('records still show old grade test records', async () => {
  const store = await newStore()
  await store.saveTestRecord({ at: 1, grade: 1, type: 'read', score: 7, max: 10, items: [], kind: 'grade' })
  window.location.hash = '#/records'
  render(<App context={makeTestContext(store, { gradeMap })} />)
  expect(await screen.findByText('7/10てん')).toBeInTheDocument()
})

test('records show stage battles with the stage number and せいかい ○もん / ○もん (old battles by type, mixed as バトル)', async () => {
  const store = await newStore()
  const items = (results: boolean[], types: Kind[] = ['read']) =>
    results.map((correct, i) => ({ questionId: questionId(`e${i}`, types[i % types.length]), char: '一', correct }))
  // 前の 100点満点の きろく（よみバトル）
  await store.saveTestRecord({ at: 1, grade: 1, type: 'read', score: 80, max: 100, items: items([true, true, true, true, false]), kind: 'stage', stageId: 'g1-02' })
  // 前の かきバトル
  await store.saveTestRecord({ at: 2, grade: 1, type: 'write', score: 10, max: 12, items: items([...Array(10).fill(true), false, false], ['write']), kind: 'stage', stageId: 'g1-01' })
  // 今の まざった バトル（type は read、items に よみと かき）
  await store.saveTestRecord({ at: 3, grade: 1, type: 'read', score: 3, max: 4, items: items([true, true, false, true], ['read', 'write']), kind: 'stage', stageId: 'g1-02' })
  await store.saveTestRecord({ at: 4, grade: 1, type: 'read', score: 9, max: 10, items: items([...Array(9).fill(true), false]), kind: 'boss', stageId: 'g1-boss' })
  window.location.hash = '#/records'
  render(<App context={makeTestContext(store, { gradeMap })} />)
  await waitFor(() => expect(screen.getByText(recordLabel('ワールド1（10きゅう） ステージ2 よみバトル'))).toBeInTheDocument())
  expect(screen.getByText(recordLabel('ワールド1（10きゅう） ステージ1 かきバトル'))).toBeInTheDocument()
  expect(screen.getByText(recordLabel('ワールド1（10きゅう） ステージ2 バトル'))).toBeInTheDocument()
  expect(screen.getByText('せいかい 4もん / 5もん')).toBeInTheDocument()
  expect(screen.getByText('せいかい 10もん / 12もん')).toBeInTheDocument()
  expect(screen.getByText('せいかい 3もん / 4もん')).toBeInTheDocument()
  expect(screen.getByText('せいかい 9もん / 10もん')).toBeInTheDocument()
  expect(screen.queryByText(/てん/)).not.toBeInTheDocument()
})

/** きろくの なまえ（ことばごとに 折れない span に わけて いる） */
function recordLabel(text: string) {
  return (_: string, el: Element | null) => !!el?.classList.contains('records__label') && el.textContent === text
}

test('the enemy of a stage battle is recorded as met when the battle starts', async () => {
  const store = await newStore()
  expect(await store.allMet()).toEqual([])
  await open(store)
  await waitFor(async () => expect((await store.allMet()).map((m) => m.id)).toEqual(['g1-01']))
  // 同期の 送る待ちにも 積む（サーバーでは creatures 表の met: の 行）
  expect((await store.outboxEntries()).some((e) => e.table === 'creatures' && e.key === 'met:g1-01')).toBe(true)
})
