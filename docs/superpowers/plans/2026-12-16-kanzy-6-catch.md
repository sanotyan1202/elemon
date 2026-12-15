# kanzy 計画6：モンスターを捕まえる・図鑑・連れていく・モンスターごとの成長 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 倒した敵を確率で捕まえて図鑑に集め、テストのたびに連れていく子を選べ、モンスターごとにレベルが上がって見た目が進化するようにする。絵と名前は対応表だけで置きかえられるようにする。

**Architecture:** モンスターの種類は `public/art/art-manifest.json` の新しい形（`creatures`: id・名前・種類・学年・段階ごとの絵）で一元管理する。記録は種類の id で IndexedDB（Dexie version 4 の `creatures` 表と profile の `companion`）に残す。経験値・レベル・進化・捕まえる確率は `src/core/` の純粋な関数。仮の絵はスクリプトで自動生成する。

**Tech Stack:** 計画1〜5と同じ。新しい依存なし。

**Spec:** `docs/superpowers/specs/2026-12-16-kanzy-catch-design.md`（親: `2026-12-15-kanzy-stages-design.md`、`2026-12-14-kanzy-design.md`。食い違いは新しいものが優先）

## Global Constraints

- 種類: 最初の3匹（`seiryu`・`byakko`・`suzaku`、5段階）＋ 学年ごとの敵10種類（id `g<学年>-<2桁>`）＋ ボス（id `g<学年>-boss`）、どちらも3段階。今回は1〜4年生（敵40・ボス4）
- 記録は id で残す。名前・絵のファイルを変えても記録はずれない。置きかえは「絵のファイルを置く → 対応表の file / name を書きかえる」だけ（PNG 可）。id は変えない
- 最初の3匹の名前は1匹1つ（せいりゅう・びゃっこ・すざく）。進化は見た目だけ、名前は変わらない
- 仮の絵: 名前と「だんかい ○」を書いた SVG をスクリプトで自動生成。今ある絵（1・2年の敵・ボス、最初の3匹の5段階）はその段階に使う
- 捕まえる確率（倒したときだけ）: ステージのテスト 50%、ボス 25%、がくねんテスト 6問10%・7問20%・8問30%・9問40%・10問50%。抽選は `ctx.rng`
- 2回目以降の捕獲: 数が増え、その子にその学年の「ステージ初クリアのボーナス」と同じ経験値
- 経験値は連れていった子に入る。1問正解: 1年5・2年10・3年20・4年35・5年55・6年80。ステージ初クリアのボーナス: 1年50・2年100・3年200・4年350・5年550・6年800。ボス初クリア: その5倍。正解の分は負けても入る
- レベル = 1 + floor(経験値 ÷ 100)、上限なし、モンスターごと。進化: 最初の3匹 Lv.10/25/45/70、捕まえたモンスター Lv.10/25
- 今までの最初の1匹の経験値（profile の exp）はその子の経験値として引き継ぐ
- 図鑑: 1〜4年生の敵とボス 44種類。まだの子は影と「？？？」。最初の3匹は図鑑の外
- 連れていく子の選択: ステージのテスト・ボス・がくねんテストの前に毎回。前回の子が最初から選ばれている
- 画面の文言はひらがな中心。識別子・コードは英語。UTF-8（BOMなし）・LF。360×640 で主なボタンがスクロールなしで見える

## Review Focus

1. **計画5の記録がある人（Dexie v3）** → v4 で開くと、選んだ最初の1匹がその経験値のまま `creatures` に入り、連れていく子の初期値になる。→ Task 2 のテスト
2. **絵や名前を対応表で変えた** → 捕まえた記録・レベルはそのまま（id で引く）。対応表にない id の記録は落とさず、図鑑・選ぶ画面に出さないだけ。→ Task 1・Task 2 のテスト
3. **同じテストの結果画面を開き直す・StrictMode** → 経験値も捕獲も1回だけ。→ Task 4 のテスト
4. **捕まえたことがない人** → 選ぶ画面は最初の1匹だけで、押すだけで始められる。→ Task 4 のテスト
5. **対応表の絵ファイルがない** → MonsterImage の代わりの絵で表示が続く。→ 既存テスト＋Task 1

---

## File Structure

```
public/art/art-manifest.json         新しい形（creatures）
public/art/README.md                 置きかえ方の説明
public/art/placeholder/*.svg         自動生成の仮の絵
scripts/make-placeholder-art.mjs     仮の絵と対応表の不足を作る
src/core/art.ts                      creatures の読み込み・引き当て（今の関数を置きかえ）
src/core/growth.ts                   経験値の表・レベル・進化・捕まえる確率（exp.ts を置きかえ）
src/storage/db.ts                    version 4: creatures 表、companion
src/ui/screens/CompanionSelect.tsx   だれを つれていく？
src/ui/screens/Zukan.tsx, ZukanDetail.tsx
src/ui/CatchScene.tsx (+css)         捕まえる演出
src/ui/screens/TestResult.tsx, TestSession.tsx, StageTest.tsx, BossTest.tsx, Home.tsx, MonsterScreen.tsx, App.tsx
src/audio/songs.ts, sound.ts          捕まえる効果音
```

---

### Task 1: モンスターの種類の対応表と仮の絵

**Files:**
- Create: `scripts/make-placeholder-art.mjs`, `public/art/placeholder/*.svg`（生成）, `public/art/README.md`
- Modify: `public/art/art-manifest.json`, `src/core/art.ts`, `src/ui/MonsterImage.tsx`（必要なら）
- Test: `tests/core/art.test.ts`, `tests/data/art-files.test.ts`

**Interfaces:**
- Produces:
  - 対応表の形: `{ "creatures": [{ "id": "seiryu", "name": "せいりゅう", "kind": "starter", "forms": ["monsters/seiryu-1.svg", …5] }, { "id": "g1-01", "name": "ぷるりん", "kind": "enemy", "grade": 1, "forms": ["enemies/g1-01.svg", "placeholder/g1-01-2.svg", "placeholder/g1-01-3.svg"] }, { "id": "g1-boss", "kind": "boss", "grade": 1, … }], "fallbackEnemy": { "file": "fallback-enemy.svg", "name": "まもの" } }`
  - `type CreatureKind = 'starter' | 'enemy' | 'boss'`、`interface Creature { id: string; name: string; kind: CreatureKind; grade?: Grade; forms: string[] /* src（art/…）*/ }`
  - `interface ArtManifest { creatures: Creature[]; byId: Map<string, Creature>; fallbackEnemy: ArtEntry }`、`parseArtManifest(json)`（starter は5段階・ほかは3段階・id の重複なし・enemy/boss は grade 必須、をチェック）
  - `formArt(c: Creature, form: number): ArtEntry`（form は 1 始まり、範囲外は端に丸める。`ArtEntry` は `{ src, name }` のまま）
  - `enemiesOf(m, grade): Creature[]`、`bossOf(m, grade): Creature | null`、`pickEnemy(m, grade, rng): Creature | null`、`creature(m, id): Creature | null`
  - 今の `monsterArtByStage`・`pickEnemy`（ArtEntry を返す版）・`bossArt` を呼んでいる箇所を新しい関数に置きかえる（MonsterImage は ArtEntry を受けたまま）
- 仮の絵: `node scripts/make-placeholder-art.mjs` が、対応表の各 form のファイルがなければ `public/art/placeholder/<id>-<form>.svg` を作り、対応表の forms をそれに向ける。SVG は viewBox `0 0 300 200`、透明の背景に、種類ごとに色の違う丸い枠と名前（大きく）と「だんかい ○」。敵・ボス用は左向きの矢印、最初の3匹用は右向き
- 3・4年生の敵20・ボス2 の仮の名前（ひらがな・カタカナ 2〜8字、子ども向け、44種で重ならない）を付ける。1・2年の名前と最初の3匹の名前（せいりゅう・びゃっこ・すざく）は対応表に書く
- README: 置きかえ手順（ファイルを置く／forms の file を書きかえる／name を書きかえる／id は変えない／PNG も可／`npm run build` で反映）

- [ ] **Step 1: 失敗するテストを書く** — `parses creatures with 5 forms for starters and 3 for others`、`rejects duplicate ids and enemies without grade`、`formArt clamps the form`、`pickEnemy picks only enemies of the grade and returns null without any`、実ファイル: `every form file exists and is a safe SVG or PNG`（既存の SVG チェックを流用）、`has 10 enemies and a boss for grades 1-4 with unique names`
- [ ] **Step 2: 失敗を確かめる**
- [ ] **Step 3: 対応表を新しい形にし、スクリプトで仮の絵を作り、art.ts と呼び出し側を直す**
- [ ] **Step 4: 通るのを確かめる** — 全体 PASS、`npm run build`
- [ ] **Step 5: コミット** — `feat: creature catalog in the art manifest with placeholder art`

---

### Task 2: モンスターごとの記録（Dexie version 4）

**Files:**
- Modify: `src/storage/db.ts`
- Test: `tests/storage/db.test.ts`

**Interfaces:**
- Produces（`Store`）:
  - `interface CreatureRecord { id: string; exp: number; count: number; firstCaughtAt: number }`
  - `allCreatures(): Promise<CreatureRecord[]>`、`getCreature(id): Promise<CreatureRecord | null>`
  - `addExp(id: string, amount: number): Promise<{ expBefore: number; expAfter: number }>`（行がなければ何もせず {0,0}）
  - `catchCreature(id: string, bonusExp: number, now: number): Promise<{ first: boolean; count: number; expBefore: number; expAfter: number }>`（初回は count 1・exp 0 で作る。2回目以降は count+1 と bonusExp）
  - `getCompanion(): Promise<string | null>`、`setCompanion(id: string): Promise<void>`
  - `chooseMonster(species, now)` は starter の行（count 1, exp 0）も作り、companion をその id にする（`maxLearned` 引数はなくす）
  - `recordStageTest` / `recordBoss` は経験値を足さない（`clearedNow` を返すだけ。`expBefore/expAfter` はなくす）。経験値は呼ぶ側が `addExp` で足す
  - `resetAll` は creatures と companion も消す
- Dexie: `version(4).stores({ …今の表…, creatures: 'id' }).upgrade(tx => …)`: profile の monster があれば `{ id: species, exp: monster.exp ?? 0, count: 1, firstCaughtAt: monster.chosenAt }` を creatures に入れ、companion を species にする。メモリの backend も同じ
- [ ] **Step 1: 失敗するテストを書く**（両 backend）— `catches a creature the first time and counts duplicates with bonus exp`、`adds exp only to an existing creature`、`remembers the companion`、`choosing a starter creates its creature and sets it as companion`、`stage and boss records no longer add exp`、`upgrades a v3 database: the chosen starter keeps its exp as a creature and becomes the companion`、`resetAll clears creatures and the companion`
- [ ] **Step 2〜4:** FAIL → 実装 → 全体 PASS（呼び出し側の型エラーは、このタスクでは最小限の直しで通す。表示の作り直しは Task 4・5）
- [ ] **Step 5: コミット** — `feat: per-creature records and companion (Dexie v4)`

---

### Task 3: 成長と捕獲の計算（core/growth.ts）

**Files:**
- Create: `src/core/growth.ts`（`src/core/exp.ts` を置きかえ、使っている箇所を直す）
- Test: `tests/core/growth.test.ts`（`tests/core/exp.test.ts` は消すか移す）

**Interfaces:**
- Produces:
  - `EXP_PER_CORRECT: Record<Grade, number> = {1:5,2:10,3:20,4:35,5:55,6:80}`、`CLEAR_BONUS: Record<Grade, number> = {1:50,2:100,3:200,4:350,5:550,6:800}`、`bossBonus(g) = CLEAR_BONUS[g] * 5`、`duplicateBonus(g) = CLEAR_BONUS[g]`
  - `levelOfExp(exp)`（今の式）、`EVOLUTION_LEVELS = { starter: [1, 10, 25, 45, 70], caught: [1, 10, 25] }`、`formOf(kind: CreatureKind, exp): number`（1始まり）、`growthProgress(kind, exp): { form; level; toNextForm: number | null /* 次の進化までの経験値 */; ratio: number }`
  - `catchChance(mode: 'stage' | 'boss' | 'grade', correct: number, total: number): number` — stage/boss は倒したとき（全問正解）だけ 0.5 / 0.25、grade は 6問以上で (correct − 5) × 0.1（10問で 0.5）、倒せないとき 0
  - `rollCatch(chance: number, rng: Rng): boolean`
- [ ] **Step 1: 失敗するテストを書く** — 表の値、`evolves starters at Lv.10/25/45/70 and caught monsters at Lv.10/25`（exp 900→1, 1000→2 …）、`growthProgress gives the exp left to the next form and null at the last form`、`catch chance is 50% for a perfect stage test, 25% for a boss, 10–50% for grade tests by correct answers and 0 when the enemy flees`、`rollCatch uses the rng`
- [ ] **Step 2〜4:** FAIL → 実装 → PASS
- [ ] **Step 5: コミット** — `feat: per-creature growth and catch chances`

---

### Task 4: 連れていく子・テストの経験値・捕まえる演出

**Files:**
- Create: `src/ui/screens/CompanionSelect.tsx`, `src/ui/CatchScene.tsx`, `src/ui/CatchScene.css`
- Modify: `src/ui/TestSession.tsx`, `src/ui/useTestRunner.ts`, `src/ui/screens/TestResult.tsx`, `StageTest.tsx`, `BossTest.tsx`, `ReadingTest.tsx`, `WritingTest.tsx`, `src/ui/TestBattle.tsx`, `src/ui/BattleArena.tsx`, `src/App.tsx`, `src/audio/songs.ts`, `src/audio/sound.ts`
- Test: `tests/ui/companionSelect.test.tsx`, `tests/ui/catch.test.tsx`, 既存のテスト画面のテスト（直す）

**Interfaces:**
- Consumes: Task 1〜3 のすべて
- Produces:
  - テストの入口（ステージ読み/書き・ボス・がくねん読み/書き）では、まず CompanionSelect を出す（同じ画面内の段階として。URL は今のまま）。前回の子（`getCompanion`）が選ばれた状態で「これで いく！」。捕まえた子がいなければ最初の1匹だけ。選ぶと `setCompanion`
  - 対戦: 左に連れていった子（その子の今の段階の絵。enemy/boss の絵は左右反転）、名前・Lv はその子のもの
  - 敵は `pickEnemy`（Creature）。ボスは `bossOf`
  - 結果（答えの書き込みがすべて終わってから、1回だけ）:
    1. 経験値 = 正解数 × EXP_PER_CORRECT[学年] ＋（ステージ/ボスの初クリアなら CLEAR_BONUS / bossBonus）を連れていった子に `addExp`
    2. 倒したら `rollCatch(catchChance(...), rng)`。成功なら `catchCreature(enemy.id, duplicateBonus(学年), now)`
    3. 表示: たおした／にげられた → 点数 → ボタン → （クリアなら）ステージクリア → 「＋N けいけんち」とレベルアップ・進化（連れていった子）→ 捕まえる演出（CatchScene: 「なかまに なりたそうに…」→ ボールがゆれる → つかまえた／にげていった。はじめてなら「ずかんに とうろく！」、2回目以降は「○ひきめ」と ボーナス）
  - 効果音: `catchShake`, `catchSuccess`, `catchFail`
  - 同じ結果画面で経験値・捕獲が二重に起きないこと（ref ガード）
- [ ] **Step 1: 失敗するテストを書く**
  - `shows the companion picker with the last companion selected and starts with one tap`
  - `only the starter is offered before catching anything`
  - `the chosen companion fights and gets the exp: correct answers × grade rate plus the clear bonus`
  - `exp is given even when the enemy flees`
  - `catches the defeated enemy when the roll succeeds and registers it in the picture book`（rng を固定）
  - `a second catch increases the count and gives the duplicate bonus`
  - `no catch roll when the enemy flees`
  - `exp and catch happen once per result`
- [ ] **Step 2〜4:** FAIL → 実装 → 全体 PASS、`npm run build`。360×640 で 選ぶ画面・捕まえる演出つきの結果画面を撮って確かめる（ボタンが見えること）
- [ ] **Step 5: コミット** — `feat: companion picker, per-creature exp and catching after battle`

---

### Task 5: 図鑑・ホーム・モンスター画面

**Files:**
- Create: `src/ui/screens/Zukan.tsx`, `src/ui/screens/ZukanDetail.tsx`
- Modify: `src/App.tsx`（`/zukan`, `/zukan/:id`）, `src/ui/screens/Home.tsx`, `src/ui/screens/MonsterScreen.tsx`, `src/ui/ExpBar.tsx`
- Test: `tests/ui/zukan.test.tsx`, ホーム・モンスター画面のテスト（直す）

**Interfaces:**
- Consumes: Task 1〜3
- Produces:
  - 図鑑: 「ずかん ○ / 44」。学年ごとに敵10とボス。捕まえた子は今の段階の絵と名前、まだの子は黒い影（絵を `filter: brightness(0)`）と「？？？」。対応表にない id の記録は数えない
  - 詳細: 大きな絵、名前、Lv、捕まえた数、はじめて捕まえた日、進化までのバー（`growthProgress`）
  - ホーム: いま連れている子（companion）の絵・名前・Lv・バー。メニューに「ずかん」を足す（ステージ・じゆうれんしゅう・がくねんテスト・ずかん・モンスター・きろく）
  - モンスター画面: 最初の1匹と捕まえた子の一覧（Lv つき）。押すと図鑑の詳細（最初の1匹も同じ詳細画面で見られる）。学年ごとの★の数は今のまま
  - `ExpBar` は `kind` と `exp` から `growthProgress` を使う
- [ ] **Step 1: 失敗するテストを書く** — `picture book shows caught creatures and silhouettes for the rest with a count out of 44`、`detail shows level, count, first caught date and the bar`、`ignores records whose id is not in the manifest`、`home shows the companion and a picture book button`、`monster screen lists the starter and caught creatures`
- [ ] **Step 2〜4:** FAIL → 実装 → 全体 PASS、`npm run build`。360×640 で 図鑑・ホームを撮って確かめる
- [ ] **Step 5: コミット** — `feat: picture book and companion on home`
