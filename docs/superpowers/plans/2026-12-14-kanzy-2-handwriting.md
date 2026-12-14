# kanzy 計画2：手書き判定・書きテスト・なぞり練習 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 指で書いた漢字を KanjiVG の手本と一画ずつ比べて〇✕を出す判定器を作り、それを使った書きテスト（10問）と、練習画面のなぞり書きを動かす。

**Architecture:** KanjiVG の SVG からビルド時のスクリプトで「各画の点列（0〜1 に正規化）と表示用の path」を学年別 JSON（`public/data/strokes-g{n}.json`）に変換する。判定は副作用のない関数群（`src/core/handwriting/`）：正規化 → 各画を等間隔に再サンプリング → 画どうしの距離行列 → ハンガリアン法で1対1対応 → しきい値判定。書く場所は SVG で描く React 部品。テストの進行は読みテストと共通のフック `useTestRunner` に切り出す。

**Tech Stack:** 計画1と同じ（Vite, React 19, TypeScript, react-router-dom, Dexie, Vitest, RTL）＋ `svg-path-properties`（devDependency、変換スクリプトでのみ使用）

**Spec:** `docs/superpowers/specs/2026-12-14-kanzy-design.md`（§6.2〜6.4、§7）。計画1の持ち越し: `docs/superpowers/plans/2026-12-14-kanzy-1-followups.md`（計画2の項）

## Global Constraints

- 書きの判定は「案A：手本の線と一画ずつ比べる」。書き順は一切見ない。線の向き（どちらから書いたか）も問わない
- 判定手順（§6.4）: ①画数が手本と違えば✕ ②書いた字全体を枠に合わせて位置と大きさを揃える ③書いた順に関係なく一番よく合う組み合わせで1対1に対応 ④対応した線どうしで始点・終点の位置と形が「だいたい」合っていれば〇 ⑤✕のときはずれていた線を手本の上で色を変えて示す
- 判定はゆるめ。目安は「大人が普通に書いた字は必ず〇、別の字や明らかに線が足りない・余る字は✕」。しきい値は設定ファイル（`src/core/handwriting/config.ts`）で調整できる
- 手書きデータは新しく集めない。KanjiVG の手本をわざと崩した字（ずらす・揺らす・大きさや傾きを変える）を自動で作ってテストする
- 書き問題: 例文中の対象の漢字を（ ）にして読みをひらがなで示す。送り仮名は（ ）の外。1問で書くのは1字。十字の補助線がある枠に指で書く。「けす」「ひとつもどす」「こたえあわせ」ボタン。答え合わせの後、書いた字と手本を重ねて表示
- 小テスト: 書きテストは書き問題だけ10問。1問10点。1問ごとに〇✕と正しい答えを表示し「つぎへ」で進む
- 苦手度は書き問題にも同じ規則（type は `'write'`）。練習のなぞり書きは苦手度に反映しない
- 練習: 薄く表示した手本の上をなぞる。書き終わったら案Aで〇✕。手本を消して書く練習もできる
- KanjiVG は CC BY-SA 3.0。由来のデータを入れるので出典をリポジトリに記載する（アプリ内の出典ページは計画3）
- スマホ縦向き（幅360px）、タップ領域48px以上、子ども向けのひらがなの文言、ネットなしで動く（線データも事前キャッシュ）
- 識別子・コードは英語、画面の文言は日本語。ファイルは UTF-8（BOMなし）・LF

## Review Focus

1. **指が枠の外に出る・枠外から書き始める**：線は枠の端で切られずに記録され、判定は正規化後の形で行う（枠の外まで書いても〇になりうる）。ページがスクロール・ズームしない。→ Task 5 のテスト
2. **点のように短い線・タップだけ**（1点しかない画）→ 落ちずに1画として数える（画数が合わなければ✕）。長さ0で割り算して NaN にならない。→ Task 2・Task 4 のテスト
3. **「一」のように縦がほぼ0の字**、**「｜」のように横がほぼ0の字** → 正規化で潰れたり無限大に引き伸ばされたりしない（縦横同じ倍率で揃える）。→ Task 2 のテスト
4. **何も書かずに「こたえあわせ」** → 押せない（ボタンが無効）。「ひとつもどす」を全部押して0画になっても同じ。→ Task 5 のテスト
5. **書いている途中で2本目の指が触れる**（マルチタッチ）→ 最初の指だけを使い、線が混ざらない。→ Task 5 のテスト

---

## File Structure

```
scripts/build-strokes.mjs           KanjiVG → strokes-g{n}.json 変換
public/data/strokes-g1.json         1年生サンプル分の線データ
THIRD_PARTY.md                      KanjiVG の出典とライセンス
src/core/strokes.ts                 線データの型・読み込み・検証
src/core/handwriting/
  config.ts                         しきい値など
  geometry.ts                       再サンプリング・正規化・線どうしの距離
  assign.ts                         ハンガリアン法
  judge.ts                          判定（公開する入口）
src/ui/
  HandwritingPad.tsx                指で書く枠（SVG）
  KanjiOverlay.tsx                  手本と書いた線の重ね表示
  useTestRunner.ts                  テスト進行の共通フック（読み・書き）
  screens/ReadingTest.tsx           useTestRunner を使う形に変更
  screens/WritingTest.tsx           書きテスト
  screens/TestTypeSelect.tsx        「かき」を有効に
  screens/PracticeDetail.tsx        なぞり書きを追加
  AppContext.tsx                    loadStrokes を追加
tests/
  handwriting/distort.ts            手本を崩した字を作るテスト用関数
  core/strokes.test.ts, core/handwriting/*.test.ts
  ui/HandwritingPad.test.tsx, ui/KanjiOverlay.test.tsx, ui/writingTest.test.tsx, ui/practice.test.tsx（追記）
```

---

### Task 1: KanjiVG の線データを取り込む

**Files:**
- Create: `scripts/build-strokes.mjs`, `public/data/strokes-g1.json`, `src/core/strokes.ts`, `tests/core/strokes.test.ts`, `THIRD_PARTY.md`
- Modify: `.gitignore`（`.cache/` を追加）, `package.json`（devDependency `svg-path-properties`、script `"strokes": "node scripts/build-strokes.mjs"`）

**Interfaces:**
- Produces:

```ts
export type Point = readonly [number, number]          // 0〜1（KanjiVG の 109×109 を 109 で割る）
export interface KanjiStrokes { d: string[]; pts: Point[][] } // d: 表示用 path（109×109 座標のまま）、pts: 判定用点列
export type StrokeSet = Record<string, KanjiStrokes>
export function parseStrokeSet(json: unknown): StrokeSet  // 不正なら Error
export async function loadStrokes(grade: Grade): Promise<StrokeSet> // fetch('./data/strokes-g{n}.json')
```

- 変換スクリプト: `node scripts/build-strokes.mjs <kanjivgのkanjiディレクトリ> <grade>` → `public/data/grade{grade}.json` の全漢字について `kanji/0XXXX.svg`（コードポイント5桁・小文字16進）を読み、`<path ... d="...">` を出現順に取り出す（＝書き順）。各 path を `svg-path-properties` で長さに沿って **32点** に等間隔サンプリングし、座標を 109 で割って小数3桁に丸める。画数が `KanjiEntry.strokeCount` と違う漢字があればエラー終了（一覧を出す）。
- KanjiVG の取得: GitHub の KanjiVG リリース（`kanjivg-YYYYMMDD-main.zip`）を `.cache/kanjivg/` にダウンロード・展開する（gitignore）。スクリプトはダウンロードしない（引数でディレクトリを受け取る）。

- [ ] **Step 1: テストを書く** `tests/core/strokes.test.ts`
  - `parseStrokeSet` が正しいデータをそのまま返す
  - `d.length !== pts.length` なら Error
  - 点が 0〜1 の範囲外（例 1.5）なら Error
  - `public/data/strokes-g1.json` を読み、`grade1.json` の全漢字が入っていて、各字の画数（`pts.length`）が `strokeCount` と一致する
  - 「一」は1画、「三」は3画、「火」は4画
- [ ] **Step 2:** FAIL を確認
- [ ] **Step 3:** `src/core/strokes.ts` と `scripts/build-strokes.mjs` を実装。KanjiVG を取得して `npm run strokes -- .cache/kanjivg/kanji 1` で `strokes-g1.json` を作る。`grade1.json` の `strokeCount` が KanjiVG と食い違ったら、`grade1.json` 側を直す（KanjiVG を正とする）
- [ ] **Step 4:** `THIRD_PARTY.md` に KanjiVG（作者 Ulrich Apel、CC BY-SA 3.0、URL、加工内容「点列に変換」）を書く
- [ ] **Step 5:** `npx vitest run` → PASS。`npm run build` 後、`dist/sw.js` に `data/strokes-g1.json` が含まれる
- [ ] **Step 6:** Commit `feat: import KanjiVG stroke data for grade 1`

---

### Task 2: 形の計算（再サンプリング・正規化・線の距離）

**Files:**
- Create: `src/core/handwriting/config.ts`, `src/core/handwriting/geometry.ts`, `tests/core/handwriting/geometry.test.ts`

**Interfaces:**
- Consumes: `Point`（Task 1）
- Produces:

```ts
// config.ts
export const RESAMPLE_POINTS = 16
export const STROKE_THRESHOLD = 0.16   // 1画の平均距離の上限（字の大きさ=1 に対して）。Task 4 で調整
export const MEAN_THRESHOLD = 0.10     // 全画の平均距離の上限。Task 4 で調整
// geometry.ts
export function resample(stroke: Point[], n: number): Point[]          // 長さに沿って等間隔 n 点。1点だけ／長さ0なら同じ点を n 個
export function normalize(strokes: Point[][]): Point[][]               // 全体の外接枠の中心を (0.5,0.5) に、長い方の辺が 1 になるよう縦横同じ倍率で拡大縮小。外接枠の長い辺が 1e-6 未満なら倍率1（中心合わせのみ）
export function strokeDistance(a: Point[], b: Point[]): number         // 同じ点数どうし。順向きの平均点間距離と、b を逆向きにした平均点間距離の小さい方
```

- 判定では、書いた線も手本も **両方** `normalize` してから比べる（手本の字の外接枠と書いた字の外接枠を揃える）。

- [ ] **Step 1: テストを書く**
  - `resample([[0,0],[1,0]], 5)` → x が 0, 0.25, 0.5, 0.75, 1
  - `resample([[0.3,0.3]], 4)` → 4点すべて (0.3,0.3)、NaN なし（Review Focus 2）
  - `normalize` で「一」型（[[0.1,0.5],[0.9,0.5]] の1画）→ 横 0〜1、縦は 0.5 のまま（Review Focus 3）
  - 縦線だけの字 → 縦 0〜1、横は 0.5（Review Focus 3）
  - 全点が同じ1点 → (0.5,0.5) に移り、NaN・Infinity なし
  - `strokeDistance(a, reverse(a)) === 0`、同じ線を 0.1 ずらすと ≈0.1
- [ ] **Step 2:** FAIL → **Step 3:** 実装 → **Step 4:** PASS
- [ ] **Step 5:** Commit `feat: handwriting geometry (resample, normalize, stroke distance)`

---

### Task 3: 線の対応づけ（ハンガリアン法）

**Files:**
- Create: `src/core/handwriting/assign.ts`, `tests/core/handwriting/assign.test.ts`

**Interfaces:**
- Produces: `export function assignMinCost(cost: number[][]): number[]` — 正方行列。返り値 `r[i]` = 行 i に割り当てた列。合計コスト最小。n=0 なら `[]`。

- [ ] **Step 1: テストを書く**
  - 3×3 の既知の例（例: `[[4,1,3],[2,0,5],[3,2,2]]` → 合計5、`[1,0,2]`）
  - 単位行列の逆（対角だけ大きい）で正しく入れ替わる
  - 8×8 のランダム行列（`seededRng`）で、全順列の総当たりと合計コストが一致
  - n=0 → `[]`、n=1 → `[0]`
- [ ] **Step 2:** FAIL → **Step 3:** O(n³) のハンガリアン法を実装 → **Step 4:** PASS
- [ ] **Step 5:** Commit `feat: min-cost stroke assignment (Hungarian)`

---

### Task 4: 判定器と自動テスト（しきい値の調整）

**Files:**
- Create: `src/core/handwriting/judge.ts`, `tests/handwriting/distort.ts`, `tests/core/handwriting/judge.test.ts`, `tests/core/handwriting/acceptance.test.ts`
- Modify: `src/core/handwriting/config.ts`（調整したしきい値）

**Interfaces:**
- Consumes: Task 1〜3
- Produces:

```ts
export interface JudgeResult {
  ok: boolean
  reason: 'stroke-count' | 'shape' | null      // ok のとき null
  badStrokes: number[]                          // ずれていた「手本の」画の番号（0始まり）。stroke-count のときは []
  matches: number[]                             // matches[手本の画] = 対応した書いた画の番号（stroke-count のときは []）
}
export function judge(drawn: Point[][], template: Point[][]): JudgeResult
// tests/handwriting/distort.ts
export interface DistortOptions { shift: number; scale: [number, number]; rotateDeg: number; jitter: number; strokeShift: number; reverseProb: number; shuffle: boolean }
export const MILD: DistortOptions  // shift 0.08, scale [0.75,1.1], rotateDeg 6, jitter 0.012, strokeShift 0.03, reverseProb 0.5, shuffle true
export function distort(t: Point[][], o: DistortOptions, rng: Rng): Point[][]
```

- judge の手順: 画数が違う → `{ok:false, reason:'stroke-count'}`。同じ → 両方 `normalize` → 各画を `RESAMPLE_POINTS` 点に `resample` → 距離行列 → `assignMinCost` → 各ペアの距離が `STROKE_THRESHOLD` を超える手本の画を `badStrokes` に。`badStrokes` が空で、かつ平均距離が `MEAN_THRESHOLD` 以下なら ok。
- `distort` は「人が普通に書いた程度のぶれ」を作る: 全体の平行移動・拡大縮小（縦横別々、範囲内）・回転、画ごとの小さな平行移動、各点のゆらぎ、確率で画の向きを逆に、`shuffle` なら画の順番を入れ替える。

- [ ] **Step 1: テストを書く** `judge.test.ts`
  - 手本そのまま → ok
  - 画を1本消す → `reason:'stroke-count'`
  - 1点だけの画を足す → `'stroke-count'`（Review Focus 2）
  - 画の順番を入れ替え・向きを逆にしても ok（書き順・向きを見ない）
  - 「十」の横線を大きく下にずらす（0.4）→ ✕、`badStrokes` にその画の番号
- [ ] **Step 2:** `acceptance.test.ts` を書く（`strokes-g1.json` 全字が対象、`seededRng` 固定）
  - **正しい字**: 各字 30 通り `distort(MILD)` → 〇の割合が **全体で 98% 以上**、どの字も 90% 以上
  - **別の字**: 画数が同じ別の字のペアすべて（例: 「日」と「月」と「目」…）で、一方の手本をもう一方として判定（ぶれなし＋MILD 5通り）→ ✕の割合が **全体で 90% 以上**
  - 結果（割合、✕になりにくかったペア）をテスト出力ではなく、失敗時のメッセージに含める
- [ ] **Step 3:** FAIL を確認 → **Step 4:** `judge` と `distort` を実装
- [ ] **Step 5:** しきい値を調整して acceptance を通す。正しい字の98%を優先し、両立できない場合は「別の字」の基準を下げずに作業を止めて報告する（DONE_WITH_CONCERNS）。最終値を `config.ts` に書き、調整の経過（試した値と割合）を報告に残す
- [ ] **Step 6:** `npx vitest run` → PASS（acceptance は 5 秒以内）
- [ ] **Step 7:** Commit `feat: handwriting judge with distortion-based acceptance tests`

---

### Task 5: 指で書く枠（HandwritingPad）

**Files:**
- Create: `src/ui/HandwritingPad.tsx`, `src/ui/HandwritingPad.css`, `tests/ui/HandwritingPad.test.tsx`

**Interfaces:**
- Consumes: `Point`
- Produces:

```tsx
export interface HandwritingPadProps {
  guide?: string[]           // 薄く表示する手本の path（KanjiStrokes.d、109×109 座標）。なぞり用
  disabled?: boolean         // 答え合わせ後など
  onSubmit(strokes: Point[][]): void  // 「こたえあわせ」で呼ぶ。点は枠に対して 0〜1（枠外は 0〜1 を超えてよい）
  submitLabel?: string       // 既定「こたえあわせ」
}
export function HandwritingPad(props: HandwritingPadProps): React.JSX.Element
```

- 正方形の枠（幅は `min(100%, 320px)`）。十字の点線の補助線。SVG で描く（`viewBox="0 0 1 1"`、線は `polyline`、太さは枠の約4%、丸い端）。
- Pointer Events。`pointerdown` で `setPointerCapture`、最初の `pointerId` だけを追う（Review Focus 5）。`touch-action: none` で枠内のスクロール・ズームを止める（Review Focus 1）。座標は `getBoundingClientRect()` から 0〜1 に変換し、枠外でも切らずに記録（Review Focus 1）。1点だけの画も1画として残す（Review Focus 2）。
- ボタン: 「けす」（全消し）、「ひとつもどす」（最後の1画を消す）、`submitLabel`。0画のときは3つとも押せない（Review Focus 4）。
- 書いた画数を「〇かく」と表示（子どもが画数を意識できるように）。

- [ ] **Step 1: テストを書く**（`getBoundingClientRect` を `{left:0, top:0, width:100, height:100}` に差し替え、`fireEvent.pointerDown/Move/Up` に `pointerId, clientX, clientY`）
  - 2画書いて「こたえあわせ」→ `onSubmit` に2画、1画目の最初の点が (0.1,0.1) など渡した座標どおり
  - 「ひとつもどす」で1画減る。「けす」で0画
  - 0画のとき「こたえあわせ」「けす」「ひとつもどす」が disabled（Review Focus 4）
  - 枠外（clientX=150）まで動かすと x=1.5 の点が記録される（Review Focus 1）
  - pointerDown だけ（move なし）で up → 1点の画が1画として数えられる（Review Focus 2）
  - pointerId=1 で書いている途中に pointerId=2 の down/move → 無視され、画は1本、点に混ざらない（Review Focus 5）
  - `guide` を渡すと手本の path が描かれる
  - 枠の要素のスタイルに `touch-action: none`
- [ ] **Step 2:** FAIL → **Step 3:** 実装 → **Step 4:** PASS
- [ ] **Step 5:** Commit `feat: HandwritingPad (SVG, pointer events, undo/clear)`

---

### Task 6: 手本と書いた線の重ね表示（KanjiOverlay）

**Files:**
- Create: `src/ui/KanjiOverlay.tsx`, `tests/ui/KanjiOverlay.test.tsx`

**Interfaces:**
- Consumes: `KanjiStrokes`, `Point`, `JudgeResult`
- Produces: `export function KanjiOverlay(props: { strokes: KanjiStrokes; drawn?: Point[][]; badStrokes?: number[] }): React.JSX.Element`

- 正方形 SVG。手本の path（`viewBox="0 0 109 109"`）を灰色で、`badStrokes` の画は赤（`stroke="#dc2626"`、class `bad`）で描く。`drawn` があれば、書いた線を手本の外接枠に合わせて（Task 2 の `normalize` を両方に適用した結果を 109 倍）青の半透明で重ねる。
- `aria-label`: ok 時「てほんと かさねた ず」。

- [ ] **Step 1: テストを書く**
  - 「十」の手本で path が2本描かれる
  - `badStrokes=[1]` → 2本目の path だけ class `bad`
  - `drawn` を渡すと polyline が画数分描かれる
- [ ] **Step 2:** FAIL → **Step 3:** 実装 → **Step 4:** PASS
- [ ] **Step 5:** Commit `feat: KanjiOverlay for judged handwriting`

---

### Task 7: テスト進行の共通化（useTestRunner）

**Files:**
- Create: `src/ui/useTestRunner.ts`
- Modify: `src/ui/screens/ReadingTest.tsx`, `src/ui/AppContext.tsx`（`loadStrokes` 追加）, `src/App.tsx`（本物の context に `loadStrokes` を入れる）, テストの context を作っている箇所（`tests/ui/*.test.tsx`、fixtures 用の `loadStrokes`）

**Interfaces:**
- Produces:

```ts
// AppContext に追加
loadStrokes: (grade: Grade) => Promise<StrokeSet>
// useTestRunner.ts
export interface TestRunner {
  state: SessionState
  answer(given: string, correct: boolean): void   // asking のときだけ。recordAnswer を1回だけ呼び、dispatch
  next(): void
  saveFailed: boolean                             // テスト記録の保存に失敗したら true
}
export function useTestRunner(grade: Grade, type: QuestionType, questions: SessionQuestion[]): TestRunner
export function useTestQuestions(grade: Grade, type: QuestionType, build: (ex: Example, data: GradeData) => SessionQuestion): { questions: SessionQuestion[] | null; failed: boolean }
```

- `useTestRunner` は、いまの `Session` の二重回答の防止（`answeredIndex`）、`recordAnswer`（type を引数から）、終わったら1回だけ `saveTestRecord`（type を引数から）をそのまま移す。
- `useTestQuestions` は、いまの `Loader` の出題処理（候補→`getStats`→`pickQuestions`→`build`）を移し、学年データは `useGradeData` を使う（計画1の持ち越し：読み込みの重複解消）。
- 保存に失敗したら、結果画面に「きろくを のこせなかったよ」と出す（計画1の持ち越し）。`TestResult` に `saveFailed?: boolean` を足す。
- 読みテストの見た目と動きは変えない。**計画1の読みテストのテストがすべてそのまま通ること**が、この作業の合格条件。

- [ ] **Step 1: テストを書く**: `tests/ui/readingTest.test.tsx` に1つ追加：`saveTestRecord` が失敗する store で10問終える → 結果画面に「きろくを のこせなかったよ」
- [ ] **Step 2:** FAIL → **Step 3:** 実装（ReadingTest を `useTestQuestions` ＋ `useTestRunner` を使う形に書き換え）
- [ ] **Step 4:** `npx vitest run` → 全件 PASS（計画1の既存テストを含む）
- [ ] **Step 5:** Commit `refactor: extract useTestRunner/useTestQuestions; notify save failure`

---

### Task 8: 書きテスト

**Files:**
- Create: `src/ui/screens/WritingTest.tsx`, `tests/ui/writingTest.test.tsx`
- Modify: `src/ui/screens/TestTypeSelect.tsx`（「かき」を `/test/:grade/write` へのリンクに）, `src/App.tsx`（ルート追加）, `tests/fixtures.ts`（fixture 用の線データ）

**Interfaces:**
- Consumes: `useTestQuestions(grade, 'write', build)`（`build` は `choices: []`）, `useTestRunner(grade, 'write', questions)`, `HandwritingPad`, `KanjiOverlay`, `judge`, `loadStrokes`, `toDisplayParts(ex, 'write', grade, gradeMap)`

- 画面: 進み具合「n / 10 もんめ」、例文（write モード、（よみ））、「（ ）の かんじを かこう」、`HandwritingPad`。
- 「こたえあわせ」→ `judge(drawn, strokes[ex.char].pts)` → `runner.answer('', result.ok)`。
- フィードバック: 〇「〇 せいかい！」／✕「✕ ざんねん」。✕で `reason==='stroke-count'` なら「かくすうが ちがうよ（てほんは 〇かく）」。正しい漢字を大きく表示し、`KanjiOverlay`（`drawn`・`badStrokes` 付き）を出す。「つぎへ」。
- 線データにその漢字が無い（データ欠け）問題は出題しない（`build` の前に候補から外す）。

- [ ] **Step 1: テストを書く**（fixtures の10字に合わせて、テスト用の線データ `grade1StrokesFixture` を `strokes-g1.json` から作るか、同じ形で用意）
  - 1年 → かき → 毎問、その字の手本の `pts` をそのまま書いた（`HandwritingPad` に pointer イベントで入力）として「こたえあわせ」→ 10問後「100てん / 100てん」、記録が1件で type `'write'`
  - 1問目で1画だけ書く → 「✕」「かくすうが ちがうよ」、その問題の stat が type `'write'` で wrong 1
  - 線データに無い字は出題されない（fixture の線データから1字抜く → その字の問題が10問に入らない）
  - TestTypeSelect の「かき」がリンクになっている
- [ ] **Step 2:** FAIL → **Step 3:** 実装 → **Step 4:** `npx vitest run` → PASS
- [ ] **Step 5:** Commit `feat: writing test with handwriting judge`

---

### Task 9: 練習画面のなぞり書き

**Files:**
- Modify: `src/ui/screens/PracticeDetail.tsx`, `tests/ui/practice.test.tsx`

**Interfaces:**
- Consumes: `HandwritingPad`（`guide`）, `KanjiOverlay`, `judge`, `loadStrokes`

- 詳細画面の例文の下に「かいて みよう」。切り替えボタン「てほん あり」／「てほん なし」（既定は あり）。あり＝`guide` に手本の path を薄く表示。
- 「こたえあわせ」→ 〇✕と `KanjiOverlay` を表示、「もういちど」で書き直し。**苦手度・記録には何も書かない**（store を呼ばない）。
- 線データが無い字は「かく れんしゅうは じゅんびちゅう」と表示し、書く枠を出さない。

- [ ] **Step 1: テストを書く**
  - 「三」の詳細で、手本どおりに3画書いて「こたえあわせ」→「〇」
  - 1画だけ → 「✕」
  - 「てほん なし」にすると手本の path が消える
  - なぞりの後も `store.allStats()` が空（苦手度に反映しない）
- [ ] **Step 2:** FAIL → **Step 3:** 実装 → **Step 4:** PASS
- [ ] **Step 5:** `npm run build` が通ること。`dist/sw.js` に `strokes-g1.json` が含まれること
- [ ] **Step 6:** Commit `feat: tracing practice on the kanji detail screen`
