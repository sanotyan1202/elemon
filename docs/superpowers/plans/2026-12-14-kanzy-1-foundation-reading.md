# kanzy 計画1：アプリの土台・読みテスト・練習 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 1年生の漢字の一部（サンプルデータ）で、練習画面・読みテスト（10問・〇✕即表示・苦手な問題が出やすい）・記録が動き、ホーム画面に追加できるWebアプリを作る。

**Architecture:** Vite + React + TypeScript の1ページアプリ（HashRouter）。漢字と例文は学年ごとのJSON（`public/data/`）から読み込み、PWAとして事前キャッシュする。出題・採点・苦手度の計算は副作用のない関数（`src/core/`）にまとめ、記録は Dexie 経由で IndexedDB に保存する。

**Tech Stack:** Vite, React, TypeScript, react-router-dom (HashRouter), Dexie, vite-plugin-pwa, Vitest, @testing-library/react, fake-indexeddb

**Spec:** `docs/superpowers/specs/2026-12-14-kanzy-design.md`

**この計画の範囲外（後の計画）:** 計画2＝手書き判定・書きテスト・なぞり練習／計画3＝1,026字の全データと例文、出典ページ／計画4＝モンスター・戦い・音・「覚えた漢字」とレベル。

## Global Constraints

- 対象: iOS Safari / Android Chrome の最新版、スマホ縦向き中心（幅 360px で崩れないこと）
- 記録は IndexedDB に保存。アカウント・同期なし。記録は端末ごとに1人分
- 子ども向けの文言: ひらがな多め、やさしい言葉。ボタンは大きく（タップ領域 高さ48px以上）
- 小テストは1回10問、1問10点、100点満点。読みテストは読み問題だけ
- 1問答えるごとに、すぐに〇か✕と正しい答えを表示し、「つぎへ」で進む
- 読み問題: 例文の中で対象の漢字1字を強調し、その例文中での実際の読み（音が変わった後の読み）を4択で答える
- 苦手度: 間違えるたび +1、正解するたび −0.5（0未満にしない）。出題の重み = 1 + 3 × 苦手度。係数は設定値（`src/core/config.ts`）
- 「問題」の単位は (例文, よみ/かき)。1回のテストで同じ漢字は2回以上出さない
- テストの出題範囲は選んだ学年の漢字のみ
- 熟字訓（今日・上手など）は出題しない
- ネットなしで動く（データJSONも事前キャッシュ）
- 公開先は GitHub Pages を想定。どのパスに置いても動くよう `base: './'` + HashRouter
- 識別子・コードは英語、画面の文言は日本語

## Review Focus

1. **選択肢の重複**：別の読みが正解と同じ文字列になる（例: 同じ漢字の音読みと訓読みが一致、他の漢字の読みと一致）→ 必ず4つの異なる選択肢で、正解はちょうど1つ。→ Task 4 のテスト
2. **候補が10問に足りない学年**（サンプルデータや将来のデータ欠け）→ 出せるだけ出し、点数は「正解数×10」で、満点は「問題数×10」と表示。→ Task 3・Task 8 のテスト
3. **選択肢の連打**：答えた後にもう一度タップしても、2回目は無視される（記録も1回だけ）。→ Task 6 のテスト
4. **テストを途中でやめる**（戻る・再読み込み）→ 答えた問題の苦手度は反映済みのまま、テスト記録（点数）は保存しない。→ Task 7・Task 8 のテスト
5. **IndexedDB が使えない**（プライベートブラウズ等）→ アプリは動き続け、ホームに「きろくが のこせません」と表示。→ Task 5 のテスト

---

## File Structure

```
kanzy/
  index.html
  vite.config.ts               PWA設定・base
  .gitignore                   node_modules, dist, .superpowers
  public/
    data/grade1.json           サンプルデータ（Task 2）
    data/kanji-grades.json     漢字→学年の対応（Task 2、サンプル）
    icons/icon-192.png, icon-512.png
  src/
    main.tsx, App.tsx          ルーティング
    core/
      config.ts                係数など
      types.ts                 データ型
      data.ts                  JSON読み込み・検証
      sentence.ts              例文の表示用変換
      weakness.ts              苦手度・重み・出題選択
      choices.ts               読みの選択肢づくり
      testSession.ts           テスト進行（reducer）
      random.ts                乱数（テストで固定できる）
      install.ts               ホーム画面追加の案内判定
    storage/db.ts              Dexie・保存と読み出し
    ui/
      SentenceView.tsx
      screens/Home.tsx, GradeSelect.tsx, TestTypeSelect.tsx,
              ReadingTest.tsx, TestResult.tsx, Records.tsx,
              PracticeList.tsx, PracticeDetail.tsx
      InstallGuide.tsx
      styles.css
  tests/                       src と同じ並び（*.test.ts / *.test.tsx）
    fixtures.ts                テスト用データ
```

---

### Task 1: プロジェクトの土台

**Files:**
- Create: Vite の react-ts テンプレート一式、`.gitignore`、`src/App.tsx`、`tests/App.test.tsx`、`vitest` 設定（`vite.config.ts` 内 `test: { environment: 'jsdom', setupFiles: ['tests/setup.ts'] }`）、`tests/setup.ts`（`@testing-library/jest-dom` と `fake-indexeddb/auto` を読み込む）

**Interfaces:**
- Produces: `App` コンポーネント（HashRouter、ルート `/` に `Home`）。`npm test` で Vitest が動く。

- [ ] **Step 1:** `git init`。`npm create vite@latest . -- --template react-ts` でプロジェクト作成。`npm i react-router-dom dexie` と `npm i -D vitest jsdom @testing-library/react @testing-library/jest-dom @testing-library/user-event fake-indexeddb vite-plugin-pwa`
- [ ] **Step 2:** `.gitignore` に `node_modules`, `dist`, `.superpowers` を入れる。テンプレートのサンプル（カウンター等）を削除
- [ ] **Step 3: 失敗するテストを書く** `tests/App.test.tsx`

```tsx
test('ホーム画面に れんしゅう と しょうテスト が出る', () => {
  render(<App />);
  expect(screen.getByRole('link', { name: 'れんしゅう' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'しょうテスト' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'きろく' })).toBeInTheDocument();
});
```

- [ ] **Step 4:** `npx vitest run tests/App.test.tsx` → FAIL
- [ ] **Step 5:** `App`（HashRouter）と仮の `Home`（3つのリンク: `/practice`, `/test`, `/records`）を作る。アプリ名の表示は「かんじー」。Task 8 で `App` が `AppContext` の Provider を持つようになるので、`App` は任意の `context` を props で受け取れる形（無ければ本物を作る）にしておく
- [ ] **Step 6:** `npx vitest run` → PASS。`npm run build` が成功すること
- [ ] **Step 7:** Commit `chore: scaffold vite react app`

---

### Task 2: データの型・サンプルデータ・読み込み

**Files:**
- Create: `src/core/types.ts`, `src/core/data.ts`, `public/data/grade1.json`, `public/data/kanji-grades.json`, `tests/core/data.test.ts`, `tests/fixtures.ts`

**Interfaces:**
- Produces:

```ts
export type Grade = 1 | 2 | 3 | 4 | 5 | 6;
export type QuestionType = 'read' | 'write';
export interface Segment { t: string; r?: string; target?: true } // r: 漢字を含む部分の読み（ひらがな）
export interface Example { id: string; char: string; segments: Segment[]; targetReading: string } // targetReading: 対象の漢字1字の、この例文中での読み
export interface KanjiEntry { char: string; grade: Grade; readings: string[]; strokeCount: number } // readings: 小学校で習う読み（ひらがな。音読みもひらがな）
export interface GradeData { grade: Grade; kanji: KanjiEntry[]; examples: Example[] }
export type GradeMap = Record<string, Grade>;
export const questionId = (exampleId: string, type: QuestionType) => `${exampleId}:${type}`;
// data.ts
export function parseGradeData(json: unknown): GradeData; // 不正なら Error を投げる
export async function loadGradeData(grade: Grade): Promise<GradeData>; // fetch('./data/grade{n}.json')
export async function loadGradeMap(): Promise<GradeMap>;
```

- `segments` の規則: target の segment は対象の漢字1字だけ（`t` が1文字、`r` === `targetReading`）。送り仮名は次の segment に入れる。漢字を含まない segment は `r` を持たない。

- [ ] **Step 1: テストを書く** `tests/core/data.test.ts`
  - `parseGradeData` が正しいデータをそのまま返す
  - target の segment がちょうど1つでないと Error
  - target の `t` が `char` と違うと Error
  - target の `r` が `targetReading` と違うと Error
  - `public/data/grade1.json` を `fs` で読み、`parseGradeData` が通り、漢字が12字以上、全漢字に例文が1件以上ある
- [ ] **Step 2:** `npx vitest run tests/core/data.test.ts` → FAIL
- [ ] **Step 3:** 型と `parseGradeData` / `loadGradeData` / `loadGradeMap` を実装
- [ ] **Step 4:** `grade1.json` を作る。1年生の漢字 12字以上（一 二 三 山 川 木 日 月 火 水 上 下 を含む）、各字に例文1〜2件。音の変化の例を1件含める（例: `一本` の `本` → `ぽん`。ただし `本` も収録する）。例:

```json
{ "id": "1-山-1", "char": "山", "targetReading": "やま",
  "segments": [ {"t":"山","r":"やま","target":true}, {"t":"にのぼる"} ] }
```

  `kanji-grades.json` には grade1.json の全漢字と、例文中に出るほかの漢字の学年を入れる。
- [ ] **Step 5:** `tests/fixtures.ts` に、テスト用の小さな `GradeData`（10字ちょうど、`一`〜`十`）と 3字だけのもの を用意
- [ ] **Step 6:** `npx vitest run` → PASS
- [ ] **Step 7:** Commit `feat: data types, sample grade1 data, loader`

---

### Task 3: 苦手度と出題の選び方

**Files:**
- Create: `src/core/config.ts`, `src/core/random.ts`, `src/core/weakness.ts`, `tests/core/weakness.test.ts`

**Interfaces:**
- Produces:

```ts
// config.ts
export const WEAKNESS_WRONG = 1, WEAKNESS_RIGHT = 0.5, WEIGHT_FACTOR = 3, QUESTIONS_PER_TEST = 10;
// random.ts
export type Rng = () => number; // [0,1)
export function seededRng(seed: number): Rng; // mulberry32 など
// weakness.ts
export interface QuestionStat { id: string; char: string; wrong: number; right: number; weakness: number; lastCorrect: boolean | null; lastAt: number | null }
export function emptyStat(id: string, char: string): QuestionStat;
export function applyAnswer(stat: QuestionStat, correct: boolean, now: number): QuestionStat;
export function weightOf(stat: QuestionStat | undefined): number; // 1 + WEIGHT_FACTOR * weakness
export interface Candidate { id: string; char: string }
export function pickQuestions(cands: Candidate[], stats: Map<string, QuestionStat>, n: number, rng: Rng): Candidate[];
```

- `pickQuestions`: 重み付きで、元に戻さずに1件ずつ選ぶ。選んだ候補と同じ `char` の候補は以後の対象から外す。返す件数は `min(n, 異なるcharの数)`。

- [ ] **Step 1: テストを書く**
  - `applyAnswer(誤)` で wrong+1, weakness+1, lastCorrect=false, lastAt=now
  - `applyAnswer(正)` で right+1, weakness−0.5。weakness 0.3 から正解 → 0（負にならない）
  - `weightOf(undefined) === 1`、weakness 2 → 7
  - `pickQuestions`: 10字×各2候補から n=10 → 10件、char がすべて異なる
  - 3字しかない → 3件（Review Focus 2）
  - 偏りの確認: 候補 A(weakness 3 → 重み10) と B〜J(重み1) から n=1 を `seededRng` で 2000回 → A が選ばれる割合 0.45〜0.65（理論値 10/19 ≈ 0.53）
- [ ] **Step 2:** FAIL を確認
- [ ] **Step 3:** 実装
- [ ] **Step 4:** `npx vitest run tests/core/weakness.test.ts` → PASS
- [ ] **Step 5:** Commit `feat: weakness tracking and weighted question picking`

---

### Task 4: 読みの4択づくり

**Files:**
- Create: `src/core/choices.ts`, `tests/core/choices.test.ts`

**Interfaces:**
- Consumes: `Example`, `KanjiEntry`, `Rng`
- Produces: `export function makeReadingChoices(ex: Example, sameGrade: KanjiEntry[], rng: Rng): string[]` — 長さ4、重複なし、`ex.targetReading` をちょうど1つ含み、順番はシャッフル。

- ほかの選択肢を取る順番: ①同じ漢字のほかの読み ②同じ学年のほかの漢字の読みのうち、文字数が正解と同じもの ③同じ学年のほかの漢字の読み全部。いずれも正解と同じ文字列は除き、各段階の中はランダムに選ぶ。
- 3つ集まらない場合（極端に小さいデータ）は、`['あ','い','う','え','お','か','き','く','け','こ']` から正解と違うものを足す。

- [ ] **Step 1: テストを書く**
  - 「山にのぼる」（正解 やま、山の読み [やま, さん]）→ 4つ、重複なし、やま を1つ含む、さん を含む
  - 同じ漢字のほかの読みが正解と同じ文字列だけの場合（読み [やま, やま]）でも、重複がなく、正解が1つ（Review Focus 1）
  - 同じ学年の別の漢字が同じ読みを持つ（例: 日 [ひ,にち]、火 [ひ,か]、正解 ひ）→ ひ が1回だけ
  - 漢字が1字しかないデータでも4つ返る
  - 同じシードなら同じ結果
- [ ] **Step 2:** FAIL を確認 → **Step 3:** 実装 → **Step 4:** PASS
- [ ] **Step 5:** Commit `feat: reading multiple-choice generation`

---

### Task 5: 記録の保存（IndexedDB）

**Files:**
- Create: `src/storage/db.ts`, `tests/storage/db.test.ts`

**Interfaces:**
- Consumes: `QuestionStat`, `applyAnswer`, `Grade`, `QuestionType`
- Produces:

```ts
export interface TestRecord { id?: number; at: number; grade: Grade; type: QuestionType; score: number; max: number; items: { questionId: string; char: string; correct: boolean }[] }
export interface Store {
  available: boolean;                                   // IndexedDB が使えるか
  getStats(ids: string[]): Promise<Map<string, QuestionStat>>;
  recordAnswer(id: string, char: string, correct: boolean, now: number): Promise<QuestionStat>;
  saveTestRecord(r: TestRecord): Promise<void>;
  listTestRecords(): Promise<TestRecord[]>;             // 新しい順
}
export async function openStore(name?: string): Promise<Store>; // 開けなければメモリ上の Store（available=false）を返す
```

- Dexie のテーブル: `stats`（主キー `id`）、`tests`（`++id`, `at`）。DB名の既定値 `kanzy`。

- [ ] **Step 1: テストを書く**（fake-indexeddb、テストごとに別のDB名）
  - `recordAnswer` を誤→正の順で呼ぶと、`getStats` で wrong 1, right 1, weakness 0.5
  - `saveTestRecord` を2回 → `listTestRecords` が新しい順
  - `indexedDB.open` が例外を投げるようにした環境で `openStore` → `available === false` で、`recordAnswer`/`getStats` はメモリ上で動く（Review Focus 5）
- [ ] **Step 2:** FAIL → **Step 3:** 実装 → **Step 4:** PASS
- [ ] **Step 5:** Commit `feat: IndexedDB store with in-memory fallback`

---

### Task 6: テストの進行（reducer）

**Files:**
- Create: `src/core/testSession.ts`, `tests/core/testSession.test.ts`

**Interfaces:**
- Produces:

```ts
export interface SessionQuestion { questionId: string; example: Example; choices: string[] } // 書きテストでは choices は空（計画2）
export type Phase = 'asking' | 'feedback' | 'finished';
export interface SessionState { questions: SessionQuestion[]; index: number; phase: Phase; answers: { questionId: string; char: string; given: string; correct: boolean }[] }
export type SessionAction = { type: 'answer'; given: string; correct: boolean } | { type: 'next' };
export function startSession(questions: SessionQuestion[]): SessionState;
export function sessionReducer(s: SessionState, a: SessionAction): SessionState;
export function scoreOf(s: SessionState): { score: number; max: number }; // 正解数×10, 問題数×10
```

- `answer` は `phase === 'asking'` のときだけ受け付け、`feedback` に移る。それ以外では状態を変えない。`next` は `feedback` のときだけ受け付け、最後の問題なら `finished`。
- 正誤の判定は呼び出し側（読みは `given === example.targetReading`、書きは計画2の判定器）が行い `correct` を渡す。

- [ ] **Step 1: テストを書く**
  - 10問すべて正解 → `finished`、`scoreOf` = {100, 100}
  - `feedback` 中の2回目の `answer` は無視され、answers は1件のまま（Review Focus 3）
  - `asking` 中の `next` は無視
  - 3問のセッションで2問正解 → {20, 30}
- [ ] **Step 2:** FAIL → **Step 3:** 実装 → **Step 4:** PASS
- [ ] **Step 5:** Commit `feat: test session reducer`

---

### Task 7: 例文の表示

**Files:**
- Create: `src/core/sentence.ts`, `src/ui/SentenceView.tsx`, `tests/core/sentence.test.ts`

**Interfaces:**
- Produces:

```ts
export type DisplayPart = { text: string; kind: 'plain' | 'target' | 'blank' };
export function toDisplayParts(ex: Example, mode: 'read' | 'write', grade: Grade, gradeOf: GradeMap): DisplayPart[];
export function SentenceView(props: { parts: DisplayPart[] }): JSX.Element; // target は太字＋下線、blank は「（よみ）」を枠付きで
```

- read: target segment → `{text: t, kind:'target'}`。write: target segment → `{text: '（' + r + '）', kind:'blank'}`。
- 対象以外の segment に、`grade` より上の学年の漢字（または `gradeOf` に無い漢字）が含まれる場合、その segment は `r`（読み）で表示する。

- [ ] **Step 1: テストを書く**
  - 「山にのぼる」read → [山(target), にのぼる(plain)]
  - 同 write → [（やま）(blank), にのぼる]
  - 「{手}{紙(target)}を書く」の例（手=1年, 紙=2年, 書=2年）を grade 2 で read → 手 は漢字のまま、書く は漢字のまま
  - 書=2年 の segment を grade 1 で表示 → その segment は読み（かく）で表示
- [ ] **Step 2:** FAIL → **Step 3:** 実装 → **Step 4:** PASS
- [ ] **Step 5:** Commit `feat: sentence display with blanks and above-grade kana`

---

### Task 8: 読みテストの画面一式と記録画面

**Files:**
- Create: `src/ui/screens/GradeSelect.tsx`, `TestTypeSelect.tsx`, `ReadingTest.tsx`, `TestResult.tsx`, `Records.tsx`, `src/ui/styles.css`, `tests/ui/readingTest.test.tsx`
- Modify: `src/App.tsx`（ルート追加）, `src/ui/screens/Home.tsx`

**Interfaces:**
- Consumes: Task 2〜7 のすべて。`Store` と `GradeData` は React context（`src/ui/AppContext.tsx`: `{ store: Store; loadGrade: (g: Grade) => Promise<GradeData>; gradeMap: GradeMap; rng: Rng }`）で渡し、テストで差し替えられるようにする。
- Produces: ルート `/test` → 学年選択 → `/test/:grade` → 種類選択（「よみ」「かき」。「かき」は計画2まで押せない＋「じゅんびちゅう」表示）→ `/test/:grade/read` → 結果。`/records`。

- 出題: その学年の全例文から `Candidate {id: questionId(ex.id,'read'), char}` を作り、`store.getStats` → `pickQuestions(…, QUESTIONS_PER_TEST, rng)` → 各問に `makeReadingChoices`。
- 答えたら即 `store.recordAnswer`（苦手度に反映）→ 〇（緑「〇 せいかい！」）か ✕（赤「✕ ざんねん」）と、正しい読みを表示。選んだ選択肢と正解の選択肢に色をつける。「つぎへ」で次へ。
- 10問終わったら `saveTestRecord` → 結果画面（「〇〇てん」と各問の〇✕一覧）。途中で離れた場合は `saveTestRecord` しない（Review Focus 4）。
- 記録画面: 日時（`M/D HH:mm`）、学年、種類（よみ/かき）、点数を新しい順に。記録が無ければ「まだ きろくが ないよ」。
- ホーム: `store.available === false` なら「この ブラウザでは きろくが のこせません」を表示（Review Focus 5）。

- [ ] **Step 1: テストを書く**（fixtures の10字データ、`seededRng`、テスト用DB名の Store を context に渡す）
  - 1年 → よみ → 毎回正解を選ぶ（画面の例文の target から正解を引く）を10回 → 結果に「100てん」、`listTestRecords` が1件で score 100
  - 1問目で不正解を選ぶ → 「✕」と正しい読みが表示され、`getStats` でその問題の wrong が 1
  - 選択肢を2回続けてクリック → wrong/right の合計が1（Review Focus 3）
  - 3問目でホームに戻る → `listTestRecords` は0件、答えた2問の stat は残る（Review Focus 4）
  - 結果の点数は常に「{score}てん / {max}てん」の形で表示する。3字だけのデータ → 3問で終わり、全問正解で「30てん / 30てん」（Review Focus 2）
  - 記録画面に保存済みの記録が表示される
- [ ] **Step 2:** FAIL → **Step 3:** 実装 → **Step 4:** `npx vitest run` → PASS
- [ ] **Step 5:** `npm run dev` で起動し、スマホ幅（360px）で1回テストを最後まで通して、崩れがないことを目で確認
- [ ] **Step 6:** Commit `feat: reading test flow, results and records screens`

---

### Task 9: 練習画面（一覧と詳細）

**Files:**
- Create: `src/ui/screens/PracticeList.tsx`, `PracticeDetail.tsx`, `tests/ui/practice.test.tsx`
- Modify: `src/App.tsx`

**Interfaces:**
- Consumes: `AppContext`, `SentenceView`, `toDisplayParts`
- Produces: `/practice` → 学年選択（`GradeSelect` を再利用）→ `/practice/:grade`（漢字のマス目一覧）→ `/practice/:grade/:char`（大きな漢字、読み一覧、例文を read モードで表示、「まえ」「つぎ」で同じ学年の漢字を移動）。なぞり書きの場所は計画2で入れるため、ここでは置かない。

- [ ] **Step 1: テストを書く**
  - 1年を選ぶと fixtures の10字がすべてリンクで並ぶ
  - 「三」を開くと fixtures の読み（さん・み）と例文が表示される
  - 最後の漢字で「つぎ」は押せない
- [ ] **Step 2:** FAIL → **Step 3:** 実装 → **Step 4:** PASS
- [ ] **Step 5:** Commit `feat: practice list and detail screens`

---

### Task 10: PWA（オフライン・ホーム画面に追加）

**Files:**
- Create: `src/core/install.ts`, `src/ui/InstallGuide.tsx`, `tests/core/install.test.ts`, `public/icons/icon-192.png`, `icon-512.png`
- Modify: `vite.config.ts`, `src/ui/screens/Home.tsx`

**Interfaces:**
- Produces: `export function shouldShowInstallGuide(ua: string, standalone: boolean): boolean` — iPhone/iPad の Safari で、ホーム画面から起動していないときだけ true。

- vite-plugin-pwa: `registerType: 'autoUpdate'`、`workbox.globPatterns: ['**/*.{js,css,html,json,svg,png}']`（`data/*.json` を含める）、manifest は `name: 'かんじー'`, `short_name: 'かんじー'`, `display: 'standalone'`, `orientation: 'portrait'`, `start_url: './'`, 背景色 `#0d1022`。`base: './'`。
- `InstallGuide`: 「したの 共有ボタン → 『ホーム画面に追加』を おしてね。きろくが きえにくく なるよ」を、ホームの上部に表示（閉じるボタン付き。閉じたことは localStorage に保存し、try/catch で囲む）。
- アイコンは仮のもの（紺地に白で「漢」）でよい。

- [ ] **Step 1: テストを書く** `shouldShowInstallGuide`
  - iPhone Safari の UA・standalone=false → true
  - 同・standalone=true → false
  - iPhone の Chrome（UA に `CriOS`）→ false
  - Android Chrome → false
- [ ] **Step 2:** FAIL → **Step 3:** 実装 → **Step 4:** PASS
- [ ] **Step 5:** `npm run build` → `dist/sw.js` と `dist/manifest.webmanifest` ができ、`dist/sw.js` の中に `data/grade1.json` が含まれることを確認
- [ ] **Step 6:** `npm run preview` で開き、DevTools でオフラインにして再読み込み → アプリが表示され、読みテストができることを確認
- [ ] **Step 7:** Commit `feat: PWA offline support and iOS install guide`
