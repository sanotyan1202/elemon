import { render, screen, within } from '@testing-library/react'
import { expOfLevel } from '../../src/core/growth'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test } from 'vitest'
import App from '../../src/App'
import { nameOf as formNameOfCreature, parseArtManifest, type ArtManifest, type Creature } from '../../src/core/art'
import { plainText } from '../../src/core/kanjiText'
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
/** しんかした すがたの なまえ（form は 1 始まり） */
const formNameOf = (id: string, form: number) => formNameOfCreature(art.byId.get(id)!, form)

test('shiny variants sit right after their boss and count in the total', async () => {
  const store = await newStore()
  await store.catchCreature('g1-boss-s1', 0, FIRST)
  await open(store, '#/zukan')
  // さいしょの 子（seiryu）も 数える。総数は 55 ＋ さいしょの 3匹
  expect(await screen.findByText('ずかん 2 / 163')).toBeInTheDocument()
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
  expect(await screen.findByText('ずかん 3 / 163')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: new RegExp(nameOf('g1-01')) })).toHaveAttribute('href', '#/zukan/g1-01')
  expect(screen.getByRole('link', { name: new RegExp(nameOf('g2-03')) })).toBeInTheDocument()
  const unknown = screen.getAllByRole('img', { name: '？？？' })
  expect(unknown).toHaveLength(160)
  expect(unknown[0]).toHaveClass('silhouette')
  expect(screen.getByRole('img', { name: nameOf('g1-01') })).not.toHaveClass('silhouette')
  expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
    'さいしょの なかま',
    'ワールド1（10きゅう）',
    'ワールド2（9きゅう）',
    'ワールド3（8きゅう）',
    'ワールド4（7きゅう）',
    'ワールド5（6きゅう）',
    'ワールド6（5きゅう）',
    'レア',
  ])
})

test('さいしょの なかま lists all 3 starters: the own one shown, the others as ？？？ silhouettes', async () => {
  const store = await newStore()
  await open(store, '#/zukan')
  await screen.findByText('ずかん 1 / 163')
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
  await store.addExp('g1-01', expOfLevel(11)) // Lv.11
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

test('the レア section lists the 3 common rares and the 9 exclusives grouped by starter, as silhouettes until met', async () => {
  const store = await newStore()
  await open(store, '#/zukan')
  await screen.findByText('ずかん 1 / 163')
  const sec = rareSection()
  const tiles = tilesIn(sec)
  expect(tiles).toHaveLength(12)
  tiles.forEach((li) => expect(li).toHaveClass('zukan-tile--unknown'))
  const groups = [...sec.querySelectorAll('.zukan-rare__group')]
  expect(groups.map((g) => g.getAttribute('data-starter'))).toEqual(['common', 'seiryu', 'byakko', 'suzaku'])
  const srcs = (g: Element) => tilesIn(g).map((li) => li.querySelector('img')?.getAttribute('src'))
  // みんなの レア: ワールド2・4・6 の じゅん
  expect(srcs(groups[0])).toEqual([2, 4, 6].map((g) => art.byId.get(`rare-g${g}`)!.forms[0]))
  for (const g of groups.slice(1)) {
    const s = g.getAttribute('data-starter')!
    expect(srcs(g)).toEqual([1, 2, 3].map((n) => art.byId.get(`ex-${s}-${n}`)!.forms[0]))
  }
  // 小見出し: みんなの レア、じぶんの子は なまえ、ほかの子は ？？？（さいしょの なかまと おなじ）
  expect(within(sec).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
    'みんなの レア',
    `${nameOf('seiryu')}の レア`,
    '？？？の レア',
    '？？？の レア',
  ])
  expect(sec.textContent).not.toMatch(new RegExp(`${nameOf('byakko')}|${nameOf('suzaku')}`))
  for (const id of ['rare-g2', 'rare-g4', 'rare-g6']) expect(sec.textContent).not.toContain(nameOf(id))
  // ほかの子の レアも 影と ？？？（なまえは 出ない）
  for (const g of groups.slice(2)) {
    tilesIn(g).forEach((li) => {
      expect(li.querySelector('img')).toHaveClass('silhouette')
      expect(li.querySelector('.companion-tile__name')?.textContent).toBe('？？？')
      expect(li.querySelector('a')).toBeNull()
    })
  }
  for (const id of ['ex-byakko-1', 'ex-suzaku-3']) expect(sec.textContent).not.toContain(nameOf(id))
  // ふつうの 学年の ところには 入らない
  for (const g of ['ワールド1（10きゅう）', 'ワールド4（7きゅう）']) {
    const sec = screen.getByRole('heading', { name: g }).closest('section')!
    expect(sec.innerHTML).not.toMatch(/ex-seiryu/)
  }
})

test('a met exclusive shows its name with a rare frame and links to the detail', async () => {
  const store = await newStore()
  await store.catchCreature('ex-seiryu-2', 0, FIRST)
  await open(store, '#/zukan')
  expect(await screen.findByText('ずかん 2 / 163')).toBeInTheDocument()
  const link = screen.getByRole('link', { name: new RegExp(nameOf('ex-seiryu-2')) })
  expect(rareSection()).toContainElement(link)
  expect(link).toHaveClass('zukan-tile--rare')
  expect(link.querySelector('img')).toHaveClass('flip')
  await userEvent.setup().click(link)
  expect(await screen.findByRole('heading', { name: nameOf('ex-seiryu-2') })).toBeInTheDocument()
  expect(screen.getByText(descOf('ex-seiryu-2'))).toBeInTheDocument()
  expect(screen.getByText('レアモンスター')).toBeInTheDocument()
})

test('another starter’s exclusive with a record is shown in its starter’s group', async () => {
  const store = await newStore()
  await store.catchCreature('ex-byakko-1', 0, FIRST)
  await open(store, '#/zukan')
  expect(await screen.findByText('ずかん 2 / 163')).toBeInTheDocument()
  const link = screen.getByRole('link', { name: new RegExp(nameOf('ex-byakko-1')) })
  expect(rareSection().querySelector('[data-starter="byakko"]')).toContainElement(link)
  expect(tilesIn(rareSection())).toHaveLength(12)
})

test('a caught common rare shows in みんなの レア with a rare frame, its badge and its world', async () => {
  const store = await newStore()
  await store.catchCreature('rare-g4', 0, FIRST)
  await open(store, '#/zukan')
  expect(await screen.findByText('ずかん 2 / 163')).toBeInTheDocument()
  const link = screen.getByRole('link', { name: new RegExp(nameOf('rare-g4')) })
  expect(rareSection().querySelector('[data-starter="common"]')).toContainElement(link)
  expect(link).toHaveClass('zukan-tile--rare')
  await userEvent.setup().click(link)
  expect(await screen.findByRole('heading', { name: nameOf('rare-g4') })).toBeInTheDocument()
  expect(screen.getByText('レアモンスター')).toBeInTheDocument()
  expect(screen.getByText('ワールド4の ステージ（まれに）')).toBeInTheDocument()
})

test('detail of another starter’s exclusive not met yet is the unseen view (no spoilers)', async () => {
  const store = await newStore()
  await open(store, '#/zukan/ex-byakko-1')
  expect(await screen.findByRole('heading', { name: '？？？' })).toBeInTheDocument()
  expect(screen.getByText('まだ なかまに なって いないよ')).toBeInTheDocument()
  expect(screen.queryByText('この子は ずかんに いないよ')).not.toBeInTheDocument()
  expect(screen.queryByText(nameOf('ex-byakko-1'))).not.toBeInTheDocument()
  expect(screen.queryByText(descOf('ex-byakko-1'))).not.toBeInTheDocument()
  expect(screen.queryByText('レアモンスター')).not.toBeInTheDocument()
  screen.getAllByRole('img', { name: '？？？' }).forEach((img) => expect(img).toHaveClass('silhouette'))
})

test('an unseen shiny variant is a silhouette in its own color with いろちがい; the boss stays black', async () => {
  const tinted = parseArtManifest({
    ...manifestJson,
    creatures: manifestJson.creatures.map((c) => (c.id === 'g2-boss-s1' ? { ...c, tint: '#3fa9e0' } : c)),
  })
  const store = await newStore()
  window.location.hash = '#/zukan'
  render(<App context={makeTestContext(store, { art: tinted })} />)
  await settled()
  await screen.findByText('ずかん 1 / 163')
  const sec = screen.getByRole('heading', { name: 'ワールド2（9きゅう）' }).closest('section')!
  const tiles = tilesIn(sec)
  const [boss, s1, s2] = tiles.slice(-3)
  // ボスは くろい 影のまま
  expect(boss).not.toHaveClass('zukan-tile--unknown-shiny')
  expect(boss.querySelector('img')).toHaveClass('silhouette')
  expect(within(boss as HTMLElement).queryByText('いろちがい')).not.toBeInTheDocument()
  for (const li of [s1, s2]) {
    expect(li).toHaveClass('zukan-tile--unknown', 'zukan-tile--unknown-shiny')
    expect(li.querySelector('.tint-silhouette')).not.toBeNull()
    expect(li.querySelector('img')).not.toHaveClass('silhouette')
    expect(li.querySelector('img')).toHaveAttribute('alt', '？？？')
    expect(li.querySelector('.companion-tile__name')?.textContent).toBe('？？？')
    expect(within(li as HTMLElement).getByText('いろちがい')).toBeInTheDocument()
    expect(li.textContent).toContain('✨')
    const fill = li.querySelector<HTMLElement>('.tint-silhouette__fill')!
    expect(fill.style.maskImage).toContain(art.byId.get(li === s1 ? 'g2-boss-s1' : 'g2-boss-s2')!.forms[0])
  }
  // tint が あれば その いろ、なければ CSS の きまった いろ（style には 入れない）
  expect(s1.querySelector('.tint-silhouette__fill')).toHaveStyle({ backgroundColor: '#3fa9e0' })
  expect(s2.querySelector<HTMLElement>('.tint-silhouette__fill')!.style.backgroundColor).toBe('')
  // なまえは ひみつ
  expect(sec.textContent).not.toContain(nameOf('g2-boss-s1'))
})

test('a met shiny variant shows normally', async () => {
  const store = await newStore()
  await store.catchCreature('g3-boss-s2', 0, FIRST)
  await open(store, '#/zukan')
  const link = await screen.findByRole('link', { name: new RegExp(nameOf('g3-boss-s2')) })
  expect(link).toHaveClass('zukan-tile--shiny')
  expect(link.querySelector('.tint-silhouette')).toBeNull()
  expect(within(link).queryByText('いろちがい')).not.toBeInTheDocument()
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
  expect(await screen.findByText('ずかん 2 / 163')).toBeInTheDocument()
})

test('detail shows level, count, first caught date and the bar', async () => {
  const store = await newStore()
  await store.catchCreature('g1-01', 0, FIRST)
  await store.catchCreature('g1-01', 0, FIRST + 86400000)
  // しんかの レベルは モンスターごと（evolveAt）。ちょうど しんかする けいけんち
  await store.addExp('g1-01', expOfLevel(art.byId.get('g1-01')!.evolveAt![0]))
  await open(store, '#/zukan/g1-01')
  // しんかしたので なまえも form 2 の なまえ
  expect(formNameOf('g1-01', 2)).not.toBe(nameOf('g1-01'))
  const first = (await screen.findAllByRole('img', { name: formNameOf('g1-01', 2) }))[0]
  // 絵は さしかえられるので、いまの manifest の form 2 を みる
  expect(first).toHaveAttribute('src', expect.stringContaining(art.byId.get('g1-01')!.forms[1]))
  expect(screen.getByRole('heading', { name: formNameOf('g1-01', 2) })).toBeInTheDocument()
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

// 印 `{漢字|よみ}` を よみに もどした 文（ボスを たおす前の 画面の 文）
const descOf = (id: string) => plainText(art.byId.get(id)!.description!)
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
  expect([lv2, lv3]).not.toEqual([10, 25])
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
  // 敵として 出る Lv.2 より 11 いじょう あと
  expect(lv).toBeGreaterThanOrEqual(13)
  expect(evoItems().map((li) => li.querySelector('.evo-row__level')?.textContent ?? null)).toEqual([null, `Lv.${lv} で しんか`])
})

test('the forms seen follow the creature own levels (one below: not yet)', async () => {
  const store = await newStore()
  await store.catchCreature('g1-01', 0, FIRST)
  const [lv] = art.byId.get('g1-01')!.evolveAt!
  // Lv.(lv-1) の さいご。まだ しんかしていない
  await store.addExp('g1-01', expOfLevel(lv) - 1)
  await open(store, '#/zukan/g1-01')
  await screen.findByRole('heading', { name: nameOf('g1-01') })
  expect(evoNames()).toEqual([nameOf('g1-01'), '？？？'])
})

test('after evolving, the forms so far are shown in order', async () => {
  const store = await newStore()
  await store.catchCreature('g1-06', 0, FIRST)
  await store.addExp('g1-06', expOfLevel(art.byId.get('g1-06')!.evolveAt![0]))
  await open(store, '#/zukan/g1-06')
  await screen.findByRole('heading', { name: formNameOf('g1-06', 2) })
  const forms = art.byId.get('g1-06')!.forms
  // すがたごとの なまえ（まだの すがたは ひみつ）
  expect(evoNames()).toEqual([nameOf('g1-06'), formNameOf('g1-06', 2), '？？？'])
  const imgs = evoItems().map((li) => li.querySelector('img')!)
  expect(imgs[0]).toHaveAttribute('src', expect.stringContaining(forms[0]))
  expect(imgs[1]).toHaveAttribute('src', expect.stringContaining(forms[1]))
  expect(imgs[2]).toHaveClass('silhouette')
  // 今の すがたに しるし
  expect(evoItems()[1]).toHaveClass('evo-row__item--now')
})

test('the evolution row tells what changed, only under the forms already seen', async () => {
  const store = await newStore()
  await store.catchCreature('g1-06', 0, FIRST)
  await store.addExp('g1-06', expOfLevel(art.byId.get('g1-06')!.evolveAt![0]))
  await open(store, '#/zukan/g1-06')
  await screen.findByRole('heading', { name: formNameOf('g1-06', 2) })
  const notes = art.byId.get('g1-06')!.evolveNotes!.map(plainText)
  expect(notes).toHaveLength(2)
  expect(evoItems().map((li) => li.querySelector('.evo-row__note')?.textContent ?? null)).toEqual([null, notes[0], null])
  // まだ 見ていない すがたの 変化は ひみつ
  expect(screen.queryByText(notes[1])).not.toBeInTheDocument()
})

test('an unknown creature shows no evolution notes', async () => {
  const store = await newStore()
  await open(store, '#/zukan/g1-06')
  await screen.findByRole('heading', { name: '？？？' })
  expect(document.querySelectorAll('.evo-row__note')).toHaveLength(0)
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

test('a met but not caught creature is a gray tile with ？？？ that links to its detail', async () => {
  const store = await newStore()
  await store.markMet('g1-02', FIRST)
  await store.markMet('g1-01', FIRST)
  await store.catchCreature('g1-01', 0, FIRST)
  await open(store, '#/zukan')
  const link = await screen.findByRole('link', { name: '？？？（であった）' })
  expect(link).toHaveAttribute('href', '#/zukan/g1-02')
  expect(link).toHaveClass('zukan-tile--met')
  const img = within(link).getByRole('img', { name: '？？？' })
  expect(img).toHaveClass('met-gray')
  expect(img).not.toHaveClass('silhouette')
  expect(img).toHaveAttribute('src', art.byId.get('g1-02')!.forms[0])
  expect(screen.queryByText(nameOf('g1-02'))).toBeNull()
  // なかまに した子は いままでどおり、であって いない子は 影
  expect(screen.getByRole('link', { name: new RegExp(nameOf('g1-01')) })).toHaveAttribute('href', '#/zukan/g1-01')
  expect(screen.getAllByRole('link', { name: '？？？（であった）' })).toHaveLength(1)
  const unmet = tilesIn(screen.getByRole('heading', { name: 'ワールド1（10きゅう）' }).closest('section')!).filter((li) =>
    li.classList.contains('zukan-tile--unknown'),
  )
  // ワールド1: ふつうの敵（なかまの g1-01・であった g1-02 を のぞく）＋ ボス ＋ いろちがい
  const world1 = art.creatures.filter((c) => c.grade === 1 && !c.rare).length
  expect(unmet.length).toBe(world1 - 2)
  unmet.forEach((li) => expect(li.querySelector('a')).toBeNull())
})

test('the detail of a met creature shows only the gray picture and であえる ばしょ', async () => {
  const store = await newStore()
  await store.markMet('g1-02', FIRST)
  await open(store, '#/zukan/g1-02')
  const place = await screen.findByRole('region', { name: 'であえる ばしょ' })
  expect(within(place).getByText('ワールド1 ステージ 1・2')).toBeInTheDocument()
  expect(screen.getByRole('img', { name: '？？？' })).toHaveClass('met-gray')
  expect(screen.queryByText(nameOf('g1-02'))).toBeNull()
  expect(screen.queryByRole('list', { name: 'のうりょく' })).toBeNull()
  expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
  expect(screen.queryByText('しんか')).toBeNull()
  const desc = plainText(art.byId.get('g1-02')!.description ?? '')
  if (desc) expect(screen.queryByText(desc)).toBeNull()
})

test('a caught creature’s detail also shows であえる ばしょ; an unmet one shows none', async () => {
  const store = await newStore()
  await store.catchCreature('g1-boss', 0, FIRST)
  await open(store, '#/zukan/g1-boss')
  await screen.findByRole('heading', { name: nameOf('g1-boss') })
  expect(within(screen.getByRole('region', { name: 'であえる ばしょ' })).getByText('ワールド1の ボス')).toBeInTheDocument()
})

test('an unmet creature’s detail stays a silhouette without であえる ばしょ', async () => {
  const store = await newStore()
  await open(store, '#/zukan/g1-03')
  expect(await screen.findByRole('heading', { name: '？？？' })).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'であえる ばしょ' })).toBeNull()
})

test('the own starter’s detail says it is one of the first three', async () => {
  const store = await newStore()
  await open(store, '#/zukan/seiryu')
  await screen.findByRole('heading', { name: nameOf('seiryu') })
  expect(within(screen.getByRole('region', { name: 'であえる ばしょ' })).getByText('さいしょに えらべる なかま')).toBeInTheDocument()
})
