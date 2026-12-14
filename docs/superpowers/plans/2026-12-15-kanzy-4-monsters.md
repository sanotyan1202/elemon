# kanzy 計画4：モンスター・戦い・音 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 最初に3匹から1匹を選び、覚えた漢字の数でレベルが上がって5段階に育つモンスターと、テスト中の簡単な戦い、敵（1・2年生の20種類）、BGMと効果音を入れる。

**Architecture:** 「覚えた漢字」「レベル」「段階」「戦いのHP」は `src/core/monster.ts` の純粋な関数で計算する。選んだモンスターと覚えた数の最大値・音の設定は IndexedDB の新しい表 `profile` に置く（Dexie version 2）。絵は `public/art/` の SVG を `art-manifest.json` で引く（差し替えはファイルと対応表だけ）。音は Web Audio で鳴らす自作の簡単なピコピコ音（音のファイルなし）。

**Tech Stack:** 計画1〜3と同じ（Vite + React 19 + TypeScript, Dexie, Vitest + RTL + fake-indexeddb）。新しい依存は入れない。

**Spec:** `docs/superpowers/specs/2026-12-14-kanzy-design.md`（§2, §5, §6.1, §6.6, §6.7, §6.8）。絵の見本: `docs/superpowers/specs/art-samples/starters-v2.html`（青竜・朱雀）、`art-samples/byakko-v3.html`（白虎）、`art-samples/battle-screen.html`（戦い画面）

## Global Constraints

- 3匹は 青竜（seiryu）・白虎（byakko）・朱雀（suzaku）。はじめて起動したときに選び、あとから変えられない（記録ごとリセットすれば選び直せる）
- 「覚えた漢字」= その漢字の読み問題と書き問題の両方で、テストでの最近の1回が正解。練習は数えない
- レベル = 1 + floor(覚えた漢字の数の最大値 ÷ 10)。最大 Lv.103。最大値を使うので下がらない
- 段階（覚えた数の最大値）: 1 = 0〜79、2 = 80〜239、3 = 240〜439、4 = 440〜699、5 = 700〜
- 戦い: 画面の上に戦いの場面（左に自分のモンスターと名前・レベル、右に敵とHPバー）、下に問題。正解 → 自分が飛び出して攻撃、敵のHPが減る。不正解 → 敵が攻撃し自分がよろける（倒れない）。10問で6問以上正解なら「たおした！」、5問以下なら敵が逃げる。勝ち負けは成長に関係しない
- 敵: 学年ごとに10種類。テストの学年の10種類からランダム。学年が上がるほど強そうな見た目。今回は1・2年生の20種類だけ作る（3〜6年生は、その学年のデータを作るときに足す）
- アニメーションは CSS だけ（動かす・揺らす・光らせる）。絵の枚数を増やさない
- 絵: 横向き。自分のモンスターは右向き、敵は左向き。紺の背景に映える、輪郭のはっきりしたベクター。背景は透明。1段階目は子竜・子虎・ひな、5段階目が見本の姿。白虎は猫っぽく見えないこと
- 絵のファイル: `public/art/monsters/<種類>-<段階>.svg`、`public/art/enemies/g<学年>-<番号2桁>.svg`。どの絵を使うかは `public/art/art-manifest.json` だけで決める（PNG への差し替えは、ファイルを置いて対応表の拡張子を変えるだけ）
- 絵のデザインはユーザーが選ぶ: 一覧ページを作って見せ、直しの指示を反映する
- 音: BGM 3曲（ホーム・戦い・勝ち）、効果音（正解・不正解・攻撃・敵の攻撃・倒した・レベルアップ・成長・ボタン）。BGM と効果音は別々にオン・オフと音量。最初のタップで音を出し始める。オフラインで鳴る
- 「レベルアップ！」はテストの結果画面で出す。段階が上がったら光って姿が変わる演出
- 画面の文言はひらがな中心のやさしい言葉。識別子・コードは英語。ファイルは UTF-8（BOMなし）・LF
- スマホ縦（360×640）で、書きテストの「こたえあわせ」ボタンがスクロールなしで見えること（戦いの場面を足しても）

## Review Focus

1. **答えの記録が終わる前に「覚えた数」を数える**（最後の問題の recordAnswer がまだ書き込み中）→ 最後の答えも数に入る。→ Task 7 のテスト
2. **計画3までに記録がある人がアップデートした**（profile がない）→ 選ぶ画面に行き、選んだ時点で今までの記録から覚えた数を数える。v1 の記録は消えない。→ Task 2・Task 4 のテスト
3. **音を鳴らせない環境**（AudioContext がない・テスト環境・タップ前）→ 例外を出さずに無音で動く。→ Task 8 のテスト
4. **絵のファイルが見つからない・対応表にない学年**（3〜6年生の敵）→ 代わりの絵で戦いが続く。→ Task 3 のテスト
5. **リセットの押しまちがい** → 2回の確認のあとだけ消える。消したあとは選ぶ画面。→ Task 9 のテスト

---

## File Structure

```
src/core/monster.ts          種類・覚えた数・レベル・段階・戦いのHP（純粋な関数）
src/core/art.ts              art-manifest の読み込みと、絵・名前の引き当て
src/storage/db.ts            profile 表（モンスター・設定）、resetAll
src/audio/sound.ts           Web Audio の音（BGM・効果音・設定・アンロック）
src/audio/songs.ts           BGM と効果音の音符データ
src/ui/AppContext.tsx        art・sound を足す
src/ui/MonsterImage.tsx      絵の表示（向き・代わりの絵）
src/ui/BattleArena.tsx       戦いの場面（CSS アニメーション）
src/ui/battle.css            戦いと演出のアニメーション
src/ui/screens/ChooseMonster.tsx   はじめの3匹えらび（/choose）
src/ui/screens/MonsterScreen.tsx   モンスター画面（/monster）
src/ui/screens/Settings.tsx        設定（/settings）: 音、リセット
src/ui/screens/Home.tsx, ReadingTest.tsx, WritingTest.tsx, TestResult.tsx, Credits.tsx   変更
src/ui/useTestRunner.ts      答えの書き込みを待ってから終わりの処理
public/art/art-manifest.json, monsters/*.svg, enemies/*.svg
docs/superpowers/specs/art-samples/catalog-monsters.html, catalog-enemies-g1-g2.html   ユーザーに見せる一覧
```

---

### Task 1: モンスターの計算（core/monster.ts）

**Files:**
- Create: `src/core/monster.ts`
- Test: `tests/core/monster.test.ts`

**Interfaces:**
- Consumes: `QuestionStat`（`src/core/weakness.ts`: `char`, `type`, `lastCorrect`, `lastAt`）
- Produces:
  - `type Species = 'seiryu' | 'byakko' | 'suzaku'`、`SPECIES: Species[]`（この順）
  - `learnedChars(stats: QuestionStat[]): Set<string>` — 字ごとに、read と write それぞれ `lastAt` が最大の記録の `lastCorrect` が両方 true の字
  - `levelOf(maxLearned: number): number` — 1 + floor(n/10)、上限 103、負や NaN は 1
  - `stageOf(maxLearned: number): 1|2|3|4|5` — 区切り `STAGE_THRESHOLDS = [0, 80, 240, 440, 700]`
  - `WIN_HITS = 6`、`enemyHp(correct: number): number` — 0〜1 の割合 = max(0, 1 − correct / WIN_HITS)
  - `battleOutcome(correct: number): 'win' | 'flee'` — correct ≥ 6 で win

- [ ] **Step 1: 失敗するテストを書く**

```ts
it('counts a kanji only when its latest read and latest write answers are both correct', () => {
  const s = (id: string, char: string, type: 'read' | 'write', lastCorrect: boolean, lastAt: number) =>
    ({ ...emptyStat(id, char, type), lastCorrect, lastAt })
  const stats = [
    s('a:read', '山', 'read', true, 1), s('a:write', '山', 'write', true, 2),          // 覚えた
    s('b:read', '川', 'read', true, 1), s('c:read', '川', 'read', false, 5),
    s('b:write', '川', 'write', true, 3),                                                // 最近の read が ✕
    s('d:read', '口', 'read', true, 1),                                                  // write がない
    s('e:read', '目', 'read', false, 1), s('f:read', '目', 'read', true, 9), s('e:write', '目', 'write', true, 4), // 最近の read が 〇
  ]
  expect([...learnedChars(stats)].sort()).toEqual(['山', '目'].sort())
})
it('levels up every 10 learned kanji and caps at 103', () => {
  expect([0, 9, 10, 79, 1026, 2000, -5, NaN].map(levelOf)).toEqual([1, 1, 2, 8, 103, 103, 1, 1])
})
it('grows through 5 stages at 80, 240, 440 and 700', () => {
  expect([0, 79, 80, 239, 240, 439, 440, 699, 700, 1026].map(stageOf)).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5])
})
it('defeats the enemy at 6 correct answers and never shows negative HP', () => {
  expect(enemyHp(0)).toBe(1); expect(enemyHp(3)).toBeCloseTo(0.5); expect(enemyHp(6)).toBe(0); expect(enemyHp(9)).toBe(0)
  expect(battleOutcome(5)).toBe('flee'); expect(battleOutcome(6)).toBe('win')
})
```

- [ ] **Step 2: 失敗を確かめる** — Run: `npx vitest run tests/core/monster.test.ts` / Expected: FAIL（モジュールがない）
- [ ] **Step 3: `src/core/monster.ts` を実装する**（上の Interfaces どおり。`lastAt` が null の記録は無視）
- [ ] **Step 4: 通るのを確かめる** — 同じコマンドで PASS
- [ ] **Step 5: コミット** — `git commit -m "feat: monster level, stage and battle math"`

---

### Task 2: モンスターと設定の保存（profile 表）

**Files:**
- Modify: `src/storage/db.ts`
- Test: `tests/storage/db.test.ts`（追記）

**Interfaces:**
- Consumes: `Species`（Task 1）
- Produces（`Store` に追加）:
  - `interface MonsterProfile { species: Species; maxLearned: number; chosenAt: number }`
  - `interface SoundSettings { bgmOn: boolean; seOn: boolean; bgmVolume: number; seVolume: number }`、`DEFAULT_SOUND: SoundSettings = { bgmOn: true, seOn: true, bgmVolume: 0.5, seVolume: 0.8 }`
  - `getMonster(): Promise<MonsterProfile | null>`
  - `chooseMonster(species: Species, maxLearned: number, now: number): Promise<MonsterProfile>` — すでに選んでいたら上書きせず既存を返す
  - `raiseMaxLearned(n: number): Promise<{ before: number; after: number }>` — after = max(before, n)。モンスターがなければ `{0, 0}` で何もしない
  - `getSound(): Promise<SoundSettings>`（なければ DEFAULT_SOUND）、`saveSound(s: SoundSettings): Promise<void>`（音量は 0〜1 に丸める）
  - `resetAll(): Promise<void>` — stats・tests・profile をすべて消す
- Dexie: `db.version(2).stores({ stats: 'id, char', tests: '++id, at', profile: 'key' })`。profile の行は `{ key: 'monster', ... }` と `{ key: 'sound', ... }`。メモリの backend にも同じものを持たせる

- [ ] **Step 1: 失敗するテストを書く**（fake-indexeddb、既存の db.test.ts の作法で）
  - `returns null before a monster is chosen and keeps the first choice` — `chooseMonster('byakko', 12, 1)` のあと `chooseMonster('suzaku', 0, 2)` しても species は byakko、maxLearned 12
  - `raises maxLearned but never lowers it` — 12 → raise(30) は `{before:12, after:30}`、raise(5) は `{before:30, after:30}`
  - `stores sound settings with defaults and clamps volume` — 初期は DEFAULT_SOUND。`saveSound({...DEFAULT_SOUND, bgmVolume: 3})` → 読むと 1
  - `resetAll clears answers, tests and the monster`
  - `opens a version-1 database without losing its records` — まず `new Dexie(name).version(1).stores({stats:'id, char', tests:'++id, at'})` で1件ずつ書いて閉じ、`openStore(name)` で開くと `allStats()` と `listTestRecords()` に残っていて、`getMonster()` は null
  - 上の profile のテストはメモリの backend でも同じく通す（`describe.each` で両方）
- [ ] **Step 2: 失敗を確かめる** — `npx vitest run tests/storage/db.test.ts` / FAIL
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 通るのを確かめる** — PASS、既存のテストも PASS
- [ ] **Step 5: コミット** — `git commit -m "feat: store monster profile and sound settings"`

---

### Task 3: 絵の対応表と、モンスターの絵（15枚）

**Files:**
- Create: `public/art/art-manifest.json`, `public/art/monsters/{seiryu,byakko,suzaku}-{1..5}.svg`, `public/art/fallback-enemy.svg`, `src/core/art.ts`, `src/ui/MonsterImage.tsx`, `docs/superpowers/specs/art-samples/catalog-monsters.html`
- Test: `tests/core/art.test.ts`, `tests/data/art-files.test.ts`

**Interfaces:**
- Consumes: `Species`, `stageOf`（Task 1）
- Produces:
  - 対応表の形:
    ```json
    { "monsters": { "seiryu": [{ "file": "monsters/seiryu-1.svg", "name": "…" }, … 5件], "byakko": […], "suzaku": […] },
      "enemies": { "1": [{ "file": "enemies/g1-01.svg", "name": "…" }, …], "2": [] },
      "fallbackEnemy": { "file": "fallback-enemy.svg", "name": "まもの" } }
    ```
    （Task 3 の時点では `enemies` は空の配列。Task 4 で埋める。3〜6 のキーはなくてよい）
  - `interface ArtEntry { src: string; name: string }`（src は `art/…` の相対パス。`base: './'` で動くように先頭に `/` を付けない）
  - `interface ArtManifest` と `parseArtManifest(json: unknown): ArtManifest`（形が違えば throw）、`loadArtManifest(): Promise<ArtManifest>`（`fetch('art/art-manifest.json')`）
  - `monsterArt(m: ArtManifest, species: Species, maxLearned: number): ArtEntry` — 段階は `stageOf`
  - `pickEnemy(m: ArtManifest, grade: Grade, rng: Rng): ArtEntry` — その学年の敵がなければ fallbackEnemy
  - `<MonsterImage art={ArtEntry} facing="right"|"left" className? />` — `<img alt={name}>`。読み込みに失敗したら `fallback-enemy.svg` に切り替える（無限ループしない）。絵そのものの向きは描くときに決め（モンスターは右向き、敵は左向き）、`facing` はクラス名で反転が要るときだけに使う
- 名前（段階の名前、この案でユーザーに見せる。変えるときは対応表だけ）:
  - 青竜: こりゅう → あおりゅう → そうりゅう → せいりゅうおう → せいりゅう
  - 白虎: こびゃっこ → しろとら → らいこ → びゃっこおう → びゃっこ
  - 朱雀: ひなすざく → ひのとり → えんちょう → すざくおう → すざく

- [ ] **Step 1: 失敗するテストを書く**
  - `tests/core/art.test.ts`: `picks the art for the stage of maxLearned`（seiryu, 79 → 1件目、80 → 2件目、700 → 5件目）、`falls back to the fallback enemy for a grade without enemies`（grade 3 → fallbackEnemy）、`picks enemies of the test grade only`（rng を変えて grade 1 の敵だけが出る）、`rejects a manifest with fewer than 5 stages`
  - `tests/data/art-files.test.ts`（実ファイルを読む）: 対応表のすべての file が `public/art/` にあり、SVG は `viewBox` を持ち、`<script`・`on…=` 属性・`http` を含まず、1ファイル 40 KB 未満。monsters は3種類×5段階
  - `tests/ui/MonsterImage.test.tsx`: `switches to the fallback image once when the image fails to load`
- [ ] **Step 2: 失敗を確かめる** — `npx vitest run tests/core/art.test.ts tests/data/art-files.test.ts tests/ui/MonsterImage.test.tsx` / FAIL
- [ ] **Step 3: 絵を描く**
  - 5段階目: 見本の SVG（青竜・朱雀は `starters-v2.html`、白虎は `byakko-v3.html`）を、そのまま1枚の SVG ファイルに取り出す。向きは右向き（見本が左向きなら `<g transform>` で反転）
  - 1〜4段階目: 同じ色・特徴を引き継いで、小さく幼い姿から少しずつ5段階目に近づける。1段階目は子竜・子虎・ひな。段階が上がるほど体が大きく、ツノ・ヒレ・翼・炎・オーラなどが増える。どの段階もかっこよく、白虎は猫っぽくしない
  - viewBox はすべて `0 0 300 200`、背景は透明、紺（#0d1022）の上で見えるように輪郭をはっきり
  - `fallback-enemy.svg`: 左向きの、黒い影のようなシンプルな敵
- [ ] **Step 4: 一覧ページを作る** — `catalog-monsters.html`: 3種類 × 5段階を紺の背景で並べ、それぞれに段階の名前と「何字で この すがた」を書く（ブラウザで直接開ける1ファイル。絵は `../../../../public/art/...` を `<img>` で参照）
- [ ] **Step 5: `src/core/art.ts` と `MonsterImage.tsx` を実装し、テストが通るのを確かめる** — PASS
- [ ] **Step 6: コミット** — `git commit -m "feat: art manifest and starter monster art (5 stages)"`

> 実行する人へ: このタスクのあとで、一覧ページをユーザーに見せる（ブラウザで開くパスを伝える）。返事を待たずに次のタスクへ進み、直しの指示が来たら、絵の直しだけを別の小さなタスクとして行う。

---

### Task 4: 1・2年生の敵（20種類）

**Files:**
- Create: `public/art/enemies/g1-01.svg` 〜 `g1-10.svg`, `g2-01.svg` 〜 `g2-10.svg`, `docs/superpowers/specs/art-samples/catalog-enemies-g1-g2.html`
- Modify: `public/art/art-manifest.json`（enemies "1", "2" を埋める）
- Test: `tests/data/art-files.test.ts`（追記）

**Interfaces:**
- Consumes: 対応表の形（Task 3）
- Produces: enemies "1" と "2" にそれぞれ10件（`{file, name}`）

- [ ] **Step 1: 失敗するテストを書く** — `has 10 enemies each for grades 1 and 2 with unique names`（名前はひらがな・カタカナで 2〜8 文字、20件で重ならない）
- [ ] **Step 2: 失敗を確かめる** — `npx vitest run tests/data/art-files.test.ts` / FAIL
- [ ] **Step 3: 敵を描く**
  - 左向き。viewBox `0 0 300 200`。背景は透明。紺の上で輪郭がはっきり
  - 1年生: 小さくて弱そうだが憎めない（小鬼、虫、スライム、小さなおばけ、きのこ、こうもり など）
  - 2年生: 1年生より少し大きく、少し強そう（いたずら狐、とげの亀、岩の小人、火の玉、大がらす など）
  - 10種類は形も色も見分けがつくように。漢字をテーマにしない。怖すぎない（小学生向け）
- [ ] **Step 4: 一覧ページを作る** — `catalog-enemies-g1-g2.html`: 学年ごとに10種類を紺の背景で並べ、名前を書く
- [ ] **Step 5: 通るのを確かめる** — PASS
- [ ] **Step 6: コミット** — `git commit -m "feat: enemy art for grades 1-2"`

> 実行する人へ: Task 3 と同じく、一覧ページをユーザーに見せ、返事を待たずに進む。

---

### Task 5: はじめの3匹えらび・ホーム・モンスター画面

**Files:**
- Create: `src/ui/screens/ChooseMonster.tsx`, `src/ui/screens/MonsterScreen.tsx`
- Modify: `src/App.tsx`, `src/ui/AppContext.tsx`, `src/ui/screens/Home.tsx`, `src/ui/styles.css`, `tests/ui/testContext.ts`
- Test: `tests/ui/chooseMonster.test.tsx`, `tests/ui/monsterScreen.test.tsx`, `tests/App.test.tsx`（追記）

**Interfaces:**
- Consumes: Task 1〜3 の関数、`Store` の profile（Task 2）
- Produces:
  - `AppContextValue` に `art: ArtManifest` を追加（`buildContext` で `loadArtManifest()` も並べて読む）。`makeTestContext` の既定値に小さな対応表を足す
  - `useMonster(): { profile: MonsterProfile | null | undefined; reload(): void }`（`src/ui/useMonster.ts`、undefined は読み込み中）
  - ルート: `/choose`（ChooseMonster）、`/monster`（MonsterScreen）。モンスターがまだないときは、`/choose` と `/credits` 以外はすべて `/choose` へ（`RequireMonster` で包む）。選んだあとに `/choose` を開いたら `/` へ

- [ ] **Step 1: 失敗するテストを書く**
  - `redirects to the monster choice before a monster is chosen`（App を開くと「どの なかまに する？」）
  - `shows the three starters with their final form and asks before deciding`（3枚のカード。押すと「この こに する？ あとから かえられないよ」と「きめる」「やめる」。「やめる」で戻る）
  - `chooses a monster with maxLearned counted from existing records`（store に 山 の read/write が両方〇の stats を入れておく → 「きめる」→ getMonster() が `{species, maxLearned: 1}` でホームへ）
  - `shows the monster, its name, level and learned count on home`（ホームに絵・名前・「Lv.」・「おぼえた かんじ ○じ」）
  - `MonsterScreen lists learned kanji per available grade and the kanji left to the next level`（1年 ○/80 じ、つぎの レベルまで あと ○じ、つぎの すがたまで あと ○じ。5段階目なら「さいごの すがた」）
- [ ] **Step 2: 失敗を確かめる** — FAIL
- [ ] **Step 3: 実装する**
  - 選ぶ画面: 3枚を縦に並べ、各カードに5段階目の絵と「そだつと こうなる」、名前（青竜/白虎/朱雀 と読み）。決めたら `store.allStats()` → `learnedChars().size` を maxLearned にして `chooseMonster`
  - ホーム: メニューの上に、紺の帯の上の自分のモンスター（今の段階の絵）・名前・Lv・覚えた数。メニューに「モンスター」を足す（れんしゅう・しょうテスト・モンスター・きろく）。ホームの右上に「せってい」（Task 9 で中身を作る。ここではリンクだけ）
  - 学年ごとの覚えた数は `gradeMap`（字→学年）で分ける
- [ ] **Step 4: 通るのを確かめる** — `npx vitest run` / 全部 PASS（既存の App・画面のテストは、testContext にモンスターを選んだ store を使うよう直す）
- [ ] **Step 5: コミット** — `git commit -m "feat: choose a starter monster, show it on home and the monster screen"`

---

### Task 6: テスト中の戦い

**Files:**
- Create: `src/ui/BattleArena.tsx`, `src/ui/battle.css`
- Modify: `src/ui/screens/ReadingTest.tsx`, `src/ui/screens/WritingTest.tsx`, `src/ui/HandwritingPad.css`
- Test: `tests/ui/battleArena.test.tsx`, `tests/ui/readingTest.test.tsx`・`writingTest.test.tsx`（追記）

**Interfaces:**
- Consumes: `monsterArt`, `pickEnemy`, `enemyHp`, `levelOf`（Task 1・3）、`useMonster`（Task 5）
- Produces:
  - `<BattleArena player={ArtEntry} level={number} enemy={ArtEntry} correct={number} event={{ kind: 'attack' | 'hurt'; seq: number } | null} />`
    - 左に自分（名前・`Lv.○`）、右に敵（名前・HPバー `role="meter"`、`aria-valuenow` は `enemyHp(correct)` の百分率）
    - `event.kind === 'attack'`: 自分に `battle--attack`（前に飛び出して戻る）、敵に `battle--hit`（光って揺れる）、斬撃の光
    - `event.kind === 'hurt'`: 敵に `battle--lunge`、自分に `battle--stagger`
    - `seq` が変わるたびにアニメーションをやり直す（key に seq を使う）
    - `enemyHp` が 0 になったら敵に `battle--weak`（点滅）。倒す演出は結果画面（Task 7）
  - 敵は1回のテストの最初に `pickEnemy(art, grade, rng)` で1度だけ選び、テスト中は変えない
- レイアウト: 戦いの場面は高さ 150px（`.battle`）。書きテストでは、書く枠の大きさを `width: min(100%, 300px, calc(100svh - 340px))`（最小 200px）にして、360×640 で「こたえあわせ」がスクロールなしで見えるようにする

- [ ] **Step 1: 失敗するテストを書く**
  - `shows the player on the left with level and the enemy with a full HP bar`
  - `plays the attack animation and lowers enemy HP after a correct answer`（ReadingTest で正しい選択肢を押す → `battle--attack` があり、HP の aria-valuenow が 83 前後）
  - `plays the hurt animation after a wrong answer and keeps HP`
  - `keeps the same enemy for the whole test`（2問目でも敵の名前が同じ）
  - `WritingTest shows the battle above the sentence`
  - CSS の大きさは jsdom で測れないので、360×640 の確認は Step 4 の画面で行う
- [ ] **Step 2: 失敗を確かめる** — FAIL
- [ ] **Step 3: 実装する**（`battle.css` の keyframes は 0.4〜0.6 秒。`prefers-reduced-motion` のときは動きを止め、色の変化だけ）
- [ ] **Step 4: 通るのを確かめ、画面を見る** — `npx vitest run` で PASS。`npm run build` → `npx vite preview` を開き、幅 360・高さ 640 の画面（ヘッドレスの Edge は最小幅が約 500px なので、360px の iframe を入れたページで撮る）で読みテスト・書きテストを撮り、書きテストの「こたえあわせ」が見えていることを確かめる。撮った画像は報告に添える
- [ ] **Step 5: コミット** — `git commit -m "feat: battle scene during tests"`

---

### Task 7: 戦いの結末・レベルアップ・成長

**Files:**
- Modify: `src/ui/useTestRunner.ts`, `src/ui/screens/TestResult.tsx`, `src/ui/battle.css`
- Test: `tests/ui/testResult.test.tsx`（新規）, `tests/ui/readingTest.test.tsx`（追記）

**Interfaces:**
- Consumes: `learnedChars`, `levelOf`, `stageOf`, `battleOutcome`（Task 1）、`raiseMaxLearned`（Task 2）、`BattleArena` の絵（Task 6）
- Produces:
  - `useTestRunner` は、終わったときに **すべての recordAnswer の書き込みを待ってから** `allStats()` → `learnedChars().size` → `raiseMaxLearned(n)` を呼び、`growth: { before: number; after: number } | null` を返す（失敗したら null のまま、結果画面は出る）
  - `TestResult` の props に `enemy: ArtEntry`, `growth` を足す
  - 結果画面の上から: 結末の場面（win: 敵が光って消え「たおした！」/ flee: 敵が右へ走って消え「にげられた…」）→ 点数 → レベルアップ（`levelOf(after) > levelOf(before)` のとき「レベルアップ！ Lv.○ → Lv.○」）→ 成長（`stageOf` が上がったとき、光ってから新しい姿と「○○に しんかした！」）→ 〇✕一覧
- [ ] **Step 1: 失敗するテストを書く**
  - `counts the last answer before raising maxLearned`（store の recordAnswer を遅らせる（`setTimeout` で 50ms 後に解決）。全問正解で終える → raiseMaxLearned に渡る数に最後の字も入っている）
  - `shows たおした！ with 6 correct and にげられた… with 5`
  - `shows the level up from before to after`（before 9 → after 10 で「Lv.1 → Lv.2」）
  - `shows the evolution when the stage goes up`（79 → 80 で「しんかした！」と2段階目の名前）
  - `does not show level up when nothing changed`
- [ ] **Step 2: 失敗を確かめる** — FAIL
- [ ] **Step 3: 実装する**（recordAnswer の Promise を ref の配列に貯め、終わりで `Promise.allSettled`）
- [ ] **Step 4: 通るのを確かめる** — PASS
- [ ] **Step 5: コミット** — `git commit -m "feat: battle ending, level up and evolution on the result screen"`

---

### Task 8: BGM と効果音

**Files:**
- Create: `src/audio/sound.ts`, `src/audio/songs.ts`, `src/ui/useSound.ts`
- Modify: `src/ui/AppContext.tsx`, `src/App.tsx`, `src/ui/screens/Home.tsx`, `ReadingTest.tsx`, `WritingTest.tsx`, `TestResult.tsx`, `ChooseMonster.tsx`
- Test: `tests/audio/sound.test.ts`, 画面のテスト（追記）

**Interfaces:**
- Consumes: `SoundSettings`, `getSound`（Task 2）
- Produces:
  - `type Bgm = 'home' | 'battle' | 'win'`、`type Se = 'correct' | 'wrong' | 'attack' | 'enemyAttack' | 'defeat' | 'levelUp' | 'evolve' | 'tap'`
  - `interface SoundEngine { unlock(): void; playBgm(b: Bgm | null): void; playSe(s: Se): void; apply(s: SoundSettings): void }`
  - `createSoundEngine(ctxFactory?: () => AudioContext | null): SoundEngine` — AudioContext を作れない環境では何もしない（例外を出さない）。`unlock()` は最初のタップで AudioContext を作り/再開し、それまでに頼まれた BGM をそこから流す
  - `silentSound: SoundEngine`（テスト用。何もしない）。`AppContextValue.sound` に入れる（`makeTestContext` の既定は silentSound）
  - `useBgm(b: Bgm | null)` — 画面が開いている間その BGM。`App` で `pointerdown` を一度だけ受けて `unlock()`。`visibilitychange` で隠れたら BGM を止め、戻ったら再開
- 音の作り: Web Audio の OscillatorNode（矩形波・三角波）と GainNode で鳴らす8ビット風。BGM は `songs.ts` の音符の並び（[音の高さ, 長さ] の配列）をループする。ホーム: 明るくゆったり（約 8 小節）、戦い: 速く勇ましい（約 8 小節）、勝ち: 短いファンファーレ（ループしない）。効果音は 0.1〜0.8 秒。音のファイルは使わない
- 鳴らす場所: ホーム・モンスター画面・選ぶ画面は home、テスト中は battle、結果画面で win は win（flee は BGM なし）。効果音は 正解 → correct のあと attack、不正解 → wrong のあと enemyAttack、たおした → defeat、レベルアップ → levelUp、成長 → evolve、主なボタン（.btn）→ tap

- [ ] **Step 1: 失敗するテストを書く**
  - `does nothing and does not throw when AudioContext is unavailable`（ctxFactory が null を返す → すべてのメソッドを呼んでも例外なし）
  - `starts the requested BGM only after unlock`（偽の AudioContext で、unlock 前は oscillator を作らず、unlock 後に作る）
  - `does not play BGM or SE when turned off`（apply で bgmOn: false → playBgm しても oscillator なし。seOn: false も同じ）
  - `applies the volume to the master gain`
  - 画面: `plays correct and attack after a right answer in the reading test`（偽の SoundEngine で呼ばれた順を記録）
- [ ] **Step 2: 失敗を確かめる** — FAIL
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 通るのを確かめる** — PASS。`npm run build` → preview を開き、パソコンで実際に鳴ることを耳で確かめられないため、報告に「実機で確認してもらう」と書く
- [ ] **Step 5: コミット** — `git commit -m "feat: chiptune BGM and sound effects with Web Audio"`

---

### Task 9: 設定画面（音・リセット）と出典

**Files:**
- Create: `src/ui/screens/Settings.tsx`
- Modify: `src/App.tsx`（`/settings`）, `src/ui/screens/Credits.tsx`
- Test: `tests/ui/settings.test.tsx`, `tests/ui/credits.test.tsx`（追記）

**Interfaces:**
- Consumes: `getSound` / `saveSound` / `resetAll`（Task 2）、`SoundEngine.apply`（Task 8）、`useMonster().reload`（Task 5）
- Produces: `/settings` 画面

- [ ] **Step 1: 失敗するテストを書く**
  - `toggles BGM and SE separately and saves them`（「おんがく」「こうかおん」のスイッチと音量のスライダー。変えると saveSound と sound.apply に同じ値）
  - `asks twice before erasing all records`（「きろくを ぜんぶ けす」→「ほんとうに けす？ モンスターも きえるよ」→「けす」→「さいごの かくにん」→「ぜんぶ けす」で resetAll。途中の「やめる」では消えない）
  - `goes to the monster choice after erasing`
  - credits: `credits the music and pictures as made for this app`（「おんがく・こうかおん・モンスターの え: このアプリのために AI（Claude）が つくったもの」）
- [ ] **Step 2: 失敗を確かめる** — FAIL
- [ ] **Step 3: 実装する**（起動時に `getSound()` を読んで `sound.apply` する処理も `App` に足す）
- [ ] **Step 4: 通るのを確かめる** — `npx vitest run` で全部 PASS、`npm run build` が通る
- [ ] **Step 5: コミット** — `git commit -m "feat: settings for sound and resetting records; credits for art and music"`

---

## 設計書との違い（ユーザーの確認が要る）

- **音の素材**: 設計書 §6.8 は「無料の音楽素材サイト（DOVA-SYNDROME、魔王魂など）から選び、ユーザーに聞いて決める」。この計画では、ファイルを使わず Web Audio で鳴らす自作のピコピコ音にする。理由: 素材サイトのダウンロードは人の操作が要り、利用規約とクレジットの確認も要る。自作なら権利の心配がなく、オフラインでも軽い。あとで素材サイトの曲に差し替えられるように、鳴らす場所は `SoundEngine` 1か所にまとめる
- **敵の数**: 今回は1・2年生の20種類だけ（3〜6年生は、その学年の漢字データを作るときに足す）。それまで 3〜6年生のテストはない
