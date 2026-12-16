import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test } from 'vitest'
import App from '../../src/App'
import { parseArtManifest, type ArtManifest, type Creature } from '../../src/core/art'
import { openStore, type Store } from '../../src/storage/db'
import { companionFacing } from '../../src/ui/screens/CompanionSelect'
import manifestJson from '../../public/art/art-manifest.json'
import { makeTestContext, settled, withMonster } from './testContext'

const art: ArtManifest = parseArtManifest(manifestJson)
const FIRST = new Date(2026, 11, 16, 12).getTime()

beforeEach(() => {
  window.location.hash = '#/'
})

async function newStore(): Promise<Store> {
  return withMonster(await openStore('test-zukan-' + Math.random()), 'seiryu')
}

async function open(store: Store, hash: string) {
  window.location.hash = hash
  render(<App context={makeTestContext(store, { art })} />)
  await settled()
}

const nameOf = (id: string) => art.byId.get(id)!.name

test('shiny variants sit right after their boss and count in the total', async () => {
  const store = await newStore()
  await store.catchCreature('g1-boss-s1', 0, FIRST)
  await open(store, '#/zukan')
  // さいしょの 子（seiryu）も 数える。総数は 55 ＋ さいしょの 3匹
  expect(await screen.findByText('ずかん 2 / 84')).toBeInTheDocument()
  const tiles = screen.getAllByRole('listitem').filter((li) => li.classList.contains('zukan-tile--unknown') || li.querySelector('.zukan-tile'))
  const ids = tiles.map((li) => li.querySelector('a')?.getAttribute('href') ?? '')
  const i = ids.indexOf('#/zukan/g1-boss-s1')
  expect(i).toBe(3 + 10 + 1)
  // 元のボス(未捕獲)が先、そのあと s1(捕獲済み)、s2(影)
  expect(tiles[i - 1]).toHaveClass('zukan-tile--unknown')
  expect(tiles[i + 1]).toHaveClass('zukan-tile--unknown')
  await userEvent.setup().click(screen.getByRole('link', { name: new RegExp(nameOf('g1-boss-s1')) }))
  expect(await screen.findByRole('heading', { name: nameOf('g1-boss-s1') })).toBeInTheDocument()
})

test('detail of an unseen variant is a silhouette', async () => {
  const store = await newStore()
  await open(store, '#/zukan/g4-boss-s2')
  expect(await screen.findByRole('heading', { name: '？？？' })).toBeInTheDocument()
})

test('picture book shows caught creatures and silhouettes for the rest with a count out of 58', async () => {
  const store = await newStore()
  await store.catchCreature('g1-01', 0, FIRST)
  await store.catchCreature('g2-03', 0, FIRST)
  await open(store, '#/zukan')
  expect(await screen.findByText('ずかん 3 / 84')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: new RegExp(nameOf('g1-01')) })).toHaveAttribute('href', '#/zukan/g1-01')
  expect(screen.getByRole('link', { name: new RegExp(nameOf('g2-03')) })).toBeInTheDocument()
  const unknown = screen.getAllByRole('img', { name: '？？？' })
  expect(unknown).toHaveLength(81)
  expect(unknown[0]).toHaveClass('silhouette')
  expect(screen.getByRole('img', { name: nameOf('g1-01') })).not.toHaveClass('silhouette')
  expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
    'さいしょの なかま',
    'ワールド1（1ねんせい）',
    'ワールド2（2ねんせい）',
    'ワールド3（3ねんせい）',
    'ワールド4（4ねんせい）',
    'ワールド5（5ねんせい）',
    'ワールド6（6ねんせい）',
    'レア',
  ])
})

test('さいしょの なかま lists all 3 starters: the own one shown, the others as ？？？ silhouettes', async () => {
  const store = await newStore()
  await open(store, '#/zukan')
  await screen.findByText('ずかん 1 / 84')
  const sec = screen.getByRole('heading', { name: 'さいしょの なかま' }).closest('section')!
  const tiles = tilesIn(sec)
  expect(tiles).toHaveLength(3)
  const own = within(sec).getByRole('link', { name: new RegExp(nameOf('seiryu')) })
  expect(own).toHaveAttribute('href', '#/zukan/seiryu')
  expect(tiles.filter((li) => li.classList.contains('zukan-tile--unknown'))).toHaveLength(2)
  expect(within(sec).getAllByText('？？？')).toHaveLength(2)
  expect(sec.textContent).not.toMatch(new RegExp(`${nameOf('byakko')}|${nameOf('suzaku')}`))
})

test('the detail shows attack and HP at the current level', async () => {
  const store = await newStore()
  await store.catchCreature('g1-01', 0, FIRST)
  await store.addExp('g1-01', 1000) // Lv.11
  await open(store, '#/zukan/g1-01')
  await screen.findByRole('heading', { name: nameOf('g1-01') })
  const base = art.byId.get('g1-01')!.stats!
  const k = Math.pow(1.04, 10)
  const stats = within(screen.getByRole('list', { name: 'のうりょく' }))
  expect(stats.getByText('こうげき').nextSibling?.textContent).toBe(String(Math.round(base.atk * k)))
  expect(stats.getByText('たいりょく').nextSibling?.textContent).toBe(String(Math.round(base.hp * k)))
})

const rareSection = () => screen.getByRole('heading', { name: 'レア' }).closest('section')!
const tilesIn = (el: Element) => [...el.querySelectorAll('.zukan-grid > li')]

test('the レア section lists only the own starter’s 3 exclusives, as silhouettes until met', async () => {
  const store = await newStore()
  await open(store, '#/zukan')
  await screen.findByText('ずかん 1 / 84')
  const tiles = tilesIn(rareSection())
  expect(tiles).toHaveLength(3)
  tiles.forEach((li) => expect(li).toHaveClass('zukan-tile--unknown'))
  expect(tiles.map((li) => li.querySelector('img')?.getAttribute('src'))).toEqual(
    ['ex-seiryu-1', 'ex-seiryu-2', 'ex-seiryu-3'].map((id) => art.byId.get(id)!.forms[0]),
  )
  // ほかの子の レアは どこにも 出ない
  const srcs = [...document.querySelectorAll('img')].map((i) => i.getAttribute('src') ?? '')
  expect(srcs.some((s) => /ex-(byakko|suzaku)/.test(s))).toBe(false)
  // ふつうの 学年の ところには 入らない
  for (const g of ['ワールド1（1ねんせい）', 'ワールド4（4ねんせい）']) {
    const sec = screen.getByRole('heading', { name: g }).closest('section')!
    expect(sec.innerHTML).not.toMatch(/ex-seiryu/)
  }
})

test('a met exclusive shows its name with a rare frame and links to the detail', async () => {
  const store = await newStore()
  await store.catchCreature('ex-seiryu-2', 0, FIRST)
  await open(store, '#/zukan')
  expect(await screen.findByText('ずかん 2 / 84')).toBeInTheDocument()
  const link = screen.getByRole('link', { name: new RegExp(nameOf('ex-seiryu-2')) })
  expect(rareSection()).toContainElement(link)
  expect(link).toHaveClass('zukan-tile--rare')
  expect(link.querySelector('img')).toHaveClass('flip')
  await userEvent.setup().click(link)
  expect(await screen.findByRole('heading', { name: nameOf('ex-seiryu-2') })).toBeInTheDocument()
  expect(screen.getByText(descOf('ex-seiryu-2'))).toBeInTheDocument()
  expect(screen.getByText('レアモンスター')).toBeInTheDocument()
})

test('another starter’s exclusive is shown only when there is a record of it', async () => {
  const store = await newStore()
  await store.catchCreature('ex-byakko-1', 0, FIRST)
  await open(store, '#/zukan')
  expect(await screen.findByText('ずかん 2 / 85')).toBeInTheDocument()
  const link = screen.getByRole('link', { name: new RegExp(nameOf('ex-byakko-1')) })
  expect(rareSection()).toContainElement(link)
  expect(tilesIn(rareSection())).toHaveLength(4)
})

test('detail of another starter’s exclusive is not in the picture book unless owned', async () => {
  const store = await newStore()
  await open(store, '#/zukan/ex-byakko-1')
  expect(await screen.findByText('この子は ずかんに いないよ')).toBeInTheDocument()
})

test('detail of an owned exclusive of another starter works', async () => {
  const store = await newStore()
  await store.catchCreature('ex-suzaku-3', 0, FIRST)
  await open(store, '#/zukan/ex-suzaku-3')
  expect(await screen.findByRole('heading', { name: nameOf('ex-suzaku-3') })).toBeInTheDocument()
})

test('detail of an own exclusive not met yet is a silhouette', async () => {
  const store = await newStore()
  await open(store, '#/zukan/ex-seiryu-3')
  expect(await screen.findByRole('heading', { name: '？？？' })).toBeInTheDocument()
  expect(screen.getByText('まだ なかまに なって いないよ')).toBeInTheDocument()
  expect(screen.queryByText('レアモンスター')).not.toBeInTheDocument()
})

test('ignores records whose id is not in the manifest', async () => {
  const store = await newStore()
  await store.catchCreature('g1-01', 0, FIRST)
  await store.catchCreature('x-unknown', 0, FIRST)
  await open(store, '#/zukan')
  expect(await screen.findByText('ずかん 2 / 84')).toBeInTheDocument()
})

test('detail shows level, count, first caught date and the bar', async () => {
  const store = await newStore()
  await store.catchCreature('g1-01', 0, FIRST)
  await store.catchCreature('g1-01', 0, FIRST + 86400000)
  // しんかの レベルは モンスターごと（evolveAt）。ちょうど しんかする けいけんち
  await store.addExp('g1-01', (art.byId.get('g1-01')!.evolveAt![0] - 1) * 100)
  await open(store, '#/zukan/g1-01')
  const first = (await screen.findAllByRole('img', { name: nameOf('g1-01') }))[0]
  // 絵は さしかえられるので、いまの manifest の form 2 を みる
  expect(first).toHaveAttribute('src', expect.stringContaining(art.byId.get('g1-01')!.forms[1]))
  expect(screen.getByRole('heading', { name: nameOf('g1-01') })).toBeInTheDocument()
  expect(document.querySelector('.exp-bar')?.textContent).toMatch(/Lv\.\d+/)
  expect(screen.getByText(/なかまに なった かず：2/)).toBeInTheDocument()
  expect(screen.getByText(/はじめて なかまに なった ひ：2026ねん12がつ16にち/)).toBeInTheDocument()
  expect(screen.queryByText(/つかまえ/)).not.toBeInTheDocument()
  expect(screen.getByRole('progressbar')).toBeInTheDocument()
})

test('detail of a creature not caught yet is a silhouette', async () => {
  const store = await newStore()
  await open(store, '#/zukan/g1-02')
  expect(await screen.findByRole('heading', { name: '？？？' })).toBeInTheDocument()
  screen.getAllByRole('img', { name: '？？？' }).forEach((img) => expect(img).toHaveClass('silhouette'))
  expect(screen.getByText('まだ なかまに なって いないよ')).toBeInTheDocument()
})

const descOf = (id: string) => art.byId.get(id)!.description!
const evoItems = () => [...document.querySelectorAll('.evo-row li')]
const evoNames = () => evoItems().map((li) => li.querySelector('.evo-row__name')?.textContent)

test('detail shows the description of a friend', async () => {
  const store = await newStore()
  await store.catchCreature('g1-01', 0, FIRST)
  await open(store, '#/zukan/g1-01')
  expect(await screen.findByText(descOf('g1-01'))).toBeInTheDocument()
  expect(document.querySelector('.zukan-desc')?.textContent).toBe(descOf('g1-01'))
})

test('the description is hidden as ？？？ until the creature becomes a friend', async () => {
  const store = await newStore()
  await open(store, '#/zukan/g1-02')
  await screen.findByRole('heading', { name: '？？？' })
  expect(document.querySelector('.zukan-desc')?.textContent).toBe('？？？')
  expect(screen.queryByText(descOf('g1-02'))).not.toBeInTheDocument()
})

test('the evolution row shows the forms up to now and silhouettes for the later ones', async () => {
  const store = await newStore()
  // いもむっし は 3つの すがた。Lv.1 なら 1つめだけ
  await store.catchCreature('g1-06', 0, FIRST)
  await open(store, '#/zukan/g1-06')
  await screen.findByRole('heading', { name: nameOf('g1-06') })
  expect(screen.getByRole('heading', { name: 'しんか' })).toBeInTheDocument()
  const forms = art.byId.get('g1-06')!.forms
  expect(evoItems()).toHaveLength(3)
  expect(evoNames()).toEqual([nameOf('g1-06'), '？？？', '？？？'])
  const imgs = evoItems().map((li) => li.querySelector('img')!)
  expect(imgs[0]).toHaveAttribute('src', expect.stringContaining(forms[0]))
  expect(imgs[0]).not.toHaveClass('silhouette')
  expect(imgs[1]).toHaveClass('silhouette')
  expect(imgs[1]).toHaveAttribute('alt', '？？？')
  expect(imgs[2]).toHaveClass('silhouette')
  // しんかの レベルは 2段階目から（影でも 見せる）。モンスターごとの evolveAt
  const [lv2, lv3] = art.byId.get('g1-06')!.evolveAt!
  expect(lv2).not.toBe(10)
  expect(evoItems().map((li) => li.querySelector('.evo-row__level')?.textContent ?? null)).toEqual([
    null,
    `Lv.${lv2} で しんか`,
    `Lv.${lv3} で しんか`,
  ])
  expect(screen.queryByText('しんかしない')).not.toBeInTheDocument()
})

test('a creature that evolves only once shows its own (late) level', async () => {
  const store = await newStore()
  await store.catchCreature('g1-01', 0, FIRST)
  await open(store, '#/zukan/g1-01')
  await screen.findByRole('heading', { name: nameOf('g1-01') })
  const [lv] = art.byId.get('g1-01')!.evolveAt!
  expect(lv).toBeGreaterThanOrEqual(20)
  expect(evoItems().map((li) => li.querySelector('.evo-row__level')?.textContent ?? null)).toEqual([null, `Lv.${lv} で しんか`])
})

test('the forms seen follow the creature own levels (one below: not yet)', async () => {
  const store = await newStore()
  await store.catchCreature('g1-01', 0, FIRST)
  const [lv] = art.byId.get('g1-01')!.evolveAt!
  // Lv.(lv-1) の さいご。まだ しんかしていない
  await store.addExp('g1-01', (lv - 1) * 100 - 1)
  await open(store, '#/zukan/g1-01')
  await screen.findByRole('heading', { name: nameOf('g1-01') })
  expect(evoNames()).toEqual([nameOf('g1-01'), '？？？'])
})

test('after evolving, the forms so far are shown in order', async () => {
  const store = await newStore()
  await store.catchCreature('g1-06', 0, FIRST)
  await store.addExp('g1-06', 1400)
  await open(store, '#/zukan/g1-06')
  await screen.findByRole('heading', { name: nameOf('g1-06') })
  const forms = art.byId.get('g1-06')!.forms
  expect(evoNames()).toEqual([nameOf('g1-06'), nameOf('g1-06'), '？？？'])
  const imgs = evoItems().map((li) => li.querySelector('img')!)
  expect(imgs[0]).toHaveAttribute('src', expect.stringContaining(forms[0]))
  expect(imgs[1]).toHaveAttribute('src', expect.stringContaining(forms[1]))
  expect(imgs[2]).toHaveClass('silhouette')
  // 今の すがたに しるし
  expect(evoItems()[1]).toHaveClass('evo-row__item--now')
})

test('a one-form creature says しんかしない', async () => {
  const store = await newStore()
  await store.catchCreature('g1-03', 0, FIRST)
  await open(store, '#/zukan/g1-03')
  await screen.findByRole('heading', { name: nameOf('g1-03') })
  expect(screen.getByText('しんかしない')).toBeInTheDocument()
})

test('an unknown creature shows all its forms as silhouettes in the evolution row', async () => {
  const store = await newStore()
  await open(store, '#/zukan/g1-06')
  await screen.findByRole('heading', { name: '？？？' })
  expect(evoNames()).toEqual(['？？？', '？？？', '？？？'])
  evoItems().forEach((li) => expect(li.querySelector('img')).toHaveClass('silhouette'))
  expect(document.querySelector('.evo-row')?.textContent).toContain(`Lv.${art.byId.get('g1-06')!.evolveAt![1]} で しんか`)
  // まだ なかまでない子は のうりょくを 見せない
  expect(screen.queryByRole('list', { name: 'のうりょく' })).not.toBeInTheDocument()
})

test('the starter shows its description and evolution row too', async () => {
  const store = await newStore()
  await open(store, '#/zukan/seiryu')
  await screen.findByRole('heading', { name: nameOf('seiryu') })
  expect(screen.getByText(descOf('seiryu'))).toBeInTheDocument()
  expect(evoNames()).toEqual([nameOf('seiryu'), '？？？', '？？？'])
})

test('detail of the starter works too', async () => {
  const store = await newStore()
  await open(store, '#/zukan/seiryu')
  expect(await screen.findByRole('heading', { name: nameOf('seiryu') })).toBeInTheDocument()
  expect(screen.getByText('Lv.1')).toBeInTheDocument()
  expect(screen.queryByText(/なかまに なった かず/)).not.toBeInTheDocument()
  expect(screen.queryByText(/はじめて なかまに なった ひ/)).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'モンスターへ' })).toHaveAttribute('href', '#/monster')
})

test('detail of a caught creature links back to the picture book', async () => {
  const store = await newStore()
  await store.catchCreature('g1-01', 0, FIRST)
  await open(store, '#/zukan/g1-01')
  expect(await screen.findByRole('link', { name: 'ずかんへ' })).toHaveAttribute('href', '#/zukan')
})

test('home shows the companion and a picture book button', async () => {
  const store = await newStore()
  await store.catchCreature('g1-01', 0, FIRST)
  await store.setCompanion('g1-01')
  await open(store, '#/')
  expect(await screen.findByRole('img', { name: nameOf('g1-01') })).toBeInTheDocument()
  expect(screen.getByText(nameOf('g1-01'))).toBeInTheDocument()
  expect(screen.getByText('Lv.1')).toBeInTheDocument()
  const names = within(screen.getByRole('navigation')).getAllByRole('link').map((a) => a.textContent)
  expect(names).toEqual(['ステージ', 'ずかん', 'モンスター', 'きろく'])
  expect(screen.getByRole('link', { name: 'ずかん' })).toHaveAttribute('href', '#/zukan')
})

test('monster screen lists the starter and caught creatures and links to the detail', async () => {
  const store = await newStore()
  await store.catchCreature('g3-04', 0, FIRST)
  await open(store, '#/monster')
  const starter = await screen.findByRole('link', { name: new RegExp(nameOf('seiryu')) })
  expect(starter).toHaveAttribute('href', '#/zukan/seiryu')
  const caught = screen.getByRole('link', { name: new RegExp(nameOf('g3-04')) })
  expect(caught).toHaveTextContent('Lv.1')
  await userEvent.setup().click(caught)
  expect(await screen.findByRole('heading', { name: nameOf('g3-04') })).toBeInTheDocument()
})

test('companionFacing flips caught art to face right, but never mirrors placeholder text', () => {
  const enemy: Creature = art.byId.get('g1-01')!
  const starter: Creature = art.byId.get('seiryu')!
  expect(companionFacing(enemy, { src: 'art/enemies/g1-01.svg', name: 'x' })).toBe('left')
  expect(companionFacing(enemy, { src: 'art/placeholder/g1-01-2.svg', name: 'x' })).toBe('right')
  expect(companionFacing(starter, { src: 'art/monsters/seiryu-1.svg', name: 'x' })).toBe('right')
})
