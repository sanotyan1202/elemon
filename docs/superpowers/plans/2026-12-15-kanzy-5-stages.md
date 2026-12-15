# kanzy 計画5：ステージ・書き順つき練習・経験値 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 10字ずつのステージとボス、書き順つきのなぞり練習、ステージのクリアで入る経験値によるレベル・進化を入れる。

**Architecture:** ステージの区切りは `scripts/build-grades.mjs` が `public/data/stages.json` に固定で書き出す。経験値・レベル・進化・ボス出題は `src/core/` の純粋な関数。ステージの記録と経験値は IndexedDB（Dexie version 3）。書き順つき練習は、手本の線（KanjiVG、書き順の直しを `data/source/stroke-order-overrides.json` で当てたもの）の「次に書くべき1本」と比べる新しい判定 `src/core/handwriting/trace.ts`。テストの判定（`judge`）は変えない。

**Tech Stack:** 計画1〜4と同じ。新しい依存は入れない。

**Spec:** `docs/superpowers/specs/2026-12-15-kanzy-stages-design.md`（親: `docs/superpowers/specs/2026-12-14-kanzy-design.md`。食い違いは前者が優先）

## Global Constraints

- ステージ: 学年ごとに `kanji-master.json` の並びで10字ずつ。端数は最後のステージに足す（11〜13字）。1年8・2年16ステージ。id は `g<学年>-<2桁>`、ボスは `g<学年>-boss`。データのある学年だけ
- ボス以外は最初から全部選べる。ボスはその学年のステージを全部クリアすると挑戦できる（「あと ○こ」を表示）
- ステージのクリア = 読みテストと書きテストの両方で一度でも100点（同じ日でなくてよい）
- ステージのテスト: そのステージの字が1回ずつ（10字なら10問）。答えは苦手度に記録。敵のHPは問題数ぶん。全問正解のときだけ「たおした！」、ほかは逃げる
- がくねんテスト（今の学年テスト）は残す。敵のHPは6問分のまま。経験値は入らない
- ボス: その学年で間違えた回数（読み＋書き）の多い順に10字（同数は苦手度、さらに同じならランダム。足りなければ残りからランダム）。1字ごとに読み/書きはまちがいの多いほう（同数ならランダム）。全問正解でクリア。敵はその学年のボス（HP 10問分）
- 経験値（初クリアのみ）: ステージ 1年100・2年140・3年180・4年220・5年260・6年300。ボスはその5倍（500・700・900・1,100・1,300・1,500）
- レベル = 1 + floor(経験値 ÷ 100)、上限なし。進化: 経験値 1,300 / 4,240 / 8,740 / 20,480 で 2〜5段階目。経験値だけで決まり、どの学年から始めてもよい
- バー: 今の段階の値から次の段階の値までの進み具合と「しんかまで あと ○ けいけんち」。5段階目は「さいごの すがた」。ホーム・モンスター画面・クリア後とボスの結果画面
- 「覚えた漢字の数」でのレベル（計画4）はやめる。経験値は 0 から始まる
- 書き順つき練習: 次に書く線を光らせ、書きはじめに●と向きの矢印。指を離したらその1本を次に書くべき線と比べる（位置・形・向き。書き順ちがいもまちがい）。合えば効果音とともに手本に合わさる短いアニメーション。まちがいは音と赤い光で消え、同じ線を書き直し、その字は「せいこう」に数えない。同じ線を3回続けてまちがえたら正しい線を光らせて自動で書き足す
- 練習: 1字ごとにモンスターのパワーアップ演出。最後に「10もじ中 ○もじ せいこう！」と、0〜3・4〜7・8〜10 の3段階の演出。練習で経験値は入らない。苦手度にも記録しない。ステージごとの練習の最高せいこう数を残す（★は付けない）
- じゆうれんしゅうの「てほん あり」も書き順つきのなぞり。「てほん なし」は今までどおり字全体を書き順を見ずに判定
- 書き順の正解: KanjiVG の順を、`data/source/stroke-order-overrides.json` で直す（並べ替え、または認める別の順番）。1・2年生の240字をAIが学校の書き順と照らし合わせ、別のAIが確かめる
- 書きの答え合わせ（テストと「てほん なし」）: 書いた字と手本を重ねずに横に並べる。ずれていた線は書いた字のほうで赤
- 絵はすべて `public/art/art-manifest.json` 経由で、あとで差し替えられる（ボスも）
- 画面の文言はひらがな中心。識別子・コードは英語。ファイルは UTF-8（BOMなし）・LF
- スマホ縦（360×640）で、なぞる枠と主なボタンがスクロールなしで見えること

## Review Focus

1. **正しい書き順でなぞった、少し崩れた線がまちがいにされる**（子どもの指）→ 判定はゆるめ。自動テストで、崩した正しい線を98%以上通す。→ Task 4 のテスト
2. **2つ目のクリア条件を満たした瞬間**（読み100点を先に取り、あとで書き100点）→ その書きテストの結果画面でクリアと経験値が出て、経験値は1回だけ入る。もう一度100点でも入らない。→ Task 2・Task 9 のテスト
3. **ボスに出す字が足りない学年／まだ何も間違えていない人** → 10問になるまでランダムで足す。→ Task 10 のテスト
4. **計画4の記録がある人（Dexie v2）** → v3 で開いても記録・モンスターが残り、経験値は0から。→ Task 2 のテスト
5. **同じ線を何度もまちがえて進めない** → 3回で自動で書き足して進む。→ Task 5 のテスト

---

## File Structure

```
scripts/build-grades.mjs           stages.json も書き出す
scripts/build-strokes.mjs          書き順の直しを当て、別の順番 alt を書き出す
data/source/stroke-order-overrides.json   書き順の直し（1・2年）
public/data/stages.json
src/core/stages.ts                 stages.json の読み込み・形の確認・字→ステージ
src/core/exp.ts                    経験値・レベル・進化・バー
src/core/boss.ts                   ボスの出題えらび
src/core/handwriting/trace.ts      書き順つきの1本判定
src/core/strokes.ts                KanjiStrokes に alt?: number[][]
src/core/testSession.ts            SessionQuestion に type?: QuestionType
src/storage/db.ts                  version 3: stageProgress 表、profile の exp
src/ui/TracePad.tsx (+css)         書き順つきのなぞり枠
src/ui/HandwritingFeedback.tsx     横に並べる答え合わせ
src/ui/ExpBar.tsx                  レベルと進化までのバー
src/ui/PowerUp.tsx (+css)          パワーアップ演出
src/ui/screens/StageList.tsx, StageDetail.tsx, StagePractice.tsx, StageTest.tsx, BossTest.tsx
src/ui/screens/Home.tsx, MonsterScreen.tsx, TestResult.tsx, PracticeDetail.tsx, Records.tsx
src/audio/songs.ts, sound.ts       効果音と、ボス戦のBGM
public/art/bosses/g1.svg, g2.svg   ボスの絵
```

---

### Task 1: ステージ一覧と経験値の計算

**Files:**
- Modify: `scripts/build-grades.mjs`
- Create: `src/core/stages.ts`, `src/core/exp.ts`, `public/data/stages.json`（スクリプトで作る）
- Test: `tests/data/stages.test.ts`, `tests/core/exp.test.ts`, `tests/core/stages.test.ts`

**Interfaces:**
- Produces:
  - `buildStages(master, grades: number[]): StagesJson`（build-grades.mjs から export）。`StagesJson = { grades: Record<string, { stages: { id: string; chars: string[] }[]; boss: { id: string } }> }`
  - `src/core/stages.ts`: `interface Stage { id: string; grade: Grade; index: number; chars: string[] }`、`interface GradeStages { grade: Grade; stages: Stage[]; bossId: string }`、`parseStages(json: unknown): GradeStages[]`（形が違えば throw）、`loadStages(): Promise<GradeStages[]>`（`fetch('./data/stages.json')`）、`findStage(all: GradeStages[], id: string): Stage | null`
  - `src/core/exp.ts`: `STAGE_EXP: Record<Grade, number> = {1:100,2:140,3:180,4:220,5:260,6:300}`、`bossExp(g: Grade): number`（×5）、`EVOLUTION_EXP = [0, 1300, 4240, 8740, 20480]`、`levelOfExp(exp: number): number`、`evolutionOf(exp: number): 1|2|3|4|5`、`expProgress(exp: number): { stage: 1|2|3|4|5; from: number; to: number | null; remaining: number | null; ratio: number }`（5段階目は to/remaining null、ratio 1）

- [ ] **Step 1: 失敗するテストを書く**
  - `splits each grade into stages of 10 in master order and adds the remainder to the last stage`（30字なら3、32字なら 10・10・12。id `g1-01`…、boss `g1-boss`）
  - `stages.json has 8 stages for grade 1 and 16 for grade 2 and covers every kanji of the grade exactly once`（実ファイル）
  - `levels up every 100 exp without a cap`（0→1, 99→1, 100→2, 27680→277）
  - `evolves at 1300, 4240, 8740 and 20480`（1299→1, 1300→2, 4240→3, 8740→4, 20480→5）
  - `evolution thresholds equal the exp of clearing every stage and boss up to grades 1, 2, 3 and 5`（kanji-master の学年ごとの字数から、ステージ数 = floor(字数/10)、経験値 = ステージ数×STAGE_EXP + bossExp を学年ごとに足して、EVOLUTION_EXP[1..4] と一致）
  - `expProgress shows the exp left to the next evolution`（exp 1000 → from 0, to 1300, remaining 300, ratio ≈ 0.769。exp 25000 → stage 5, remaining null, ratio 1）
  - `parseStages rejects a stage without chars`
- [ ] **Step 2: 失敗を確かめる** — `npx vitest run tests/data/stages.test.ts tests/core/exp.test.ts tests/core/stages.test.ts` / FAIL
- [ ] **Step 3: 実装し、`npm run grades` で stages.json を作る**
- [ ] **Step 4: 通るのを確かめる** — PASS、`npx vitest run` 全体も PASS
- [ ] **Step 5: コミット** — `git commit -m "feat: stage list and exp/level/evolution math"`

---

### Task 2: ステージの記録と経験値の保存（Dexie version 3）

**Files:**
- Modify: `src/storage/db.ts`
- Test: `tests/storage/db.test.ts`（追記）

**Interfaces:**
- Consumes: `bossExp`, `STAGE_EXP`（Task 1）
- Produces（`Store` に追加・変更）:
  - `MonsterProfile` に `exp: number`（ない古い行は 0 として読む）
  - `interface StageProgress { id: string; bestRead: number; bestWrite: number; bestPractice: number; bossBest: number; clearedAt: number | null }`（点数は 0〜100、bestPractice は せいこう数、bossBest は正解数）
  - `getStageProgress(ids: string[]): Promise<Map<string, StageProgress>>`、`allStageProgress(): Promise<StageProgress[]>`
  - `recordStageTest(id: string, type: 'read' | 'write', score: number, exp: number, now: number): Promise<StageOutcome>`
  - `recordBoss(id: string, correct: number, total: number, exp: number, now: number): Promise<StageOutcome>`
  - `recordPractice(id: string, successes: number): Promise<void>`
  - `interface StageOutcome { clearedNow: boolean; expBefore: number; expAfter: number }` — 初めてクリアした回だけ clearedNow true で exp を足す（ステージ: 読み・書き両方が100になった瞬間。ボス: correct === total の初回）。stageProgress と profile の更新は1つのトランザクションで
  - `TestRecord` に `stageId?: string` と `kind?: 'stage' | 'boss' | 'grade'`
  - `resetAll` は stageProgress も消す
- Dexie: `version(3).stores({ stats: 'id, char', tests: '++id, at', profile: 'key', stageProgress: 'id' })`。メモリの backend も同じ

- [ ] **Step 1: 失敗するテストを書く**（両方の backend で `describe.each`）
  - `clears a stage only when both read and write have reached 100, and adds exp once`（read 100 → clearedNow false、exp そのまま。write 90 → false。write 100 → true、exp +140。もう一度 write 100 → false、exp そのまま）
  - `keeps the best scores`（read 80 のあと 60 → bestRead 80）
  - `clears the boss only with all correct and adds its exp once`
  - `records the best practice successes`
  - `reads a v2 monster without exp as exp 0 and keeps v2 records`（v2 のスキーマで monster・stats・tests を書いて閉じ、openStore で開く）
  - `resetAll clears stage progress`
- [ ] **Step 2: 失敗を確かめる** — `npx vitest run tests/storage/db.test.ts` / FAIL
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 通るのを確かめる** — PASS、全体も PASS
- [ ] **Step 5: コミット** — `git commit -m "feat: store stage progress and monster exp"`

---

### Task 3: 書き順の直し（1・2年生240字の照らし合わせ）

**Files:**
- Create: `data/source/stroke-order-overrides.json`, `data/source/STROKE-ORDER.md`（照らし合わせの記録）
- Modify: `scripts/build-strokes.mjs`, `src/core/strokes.ts`, `public/data/strokes-g1.json`, `strokes-g2.json`（スクリプトで作り直す）
- Test: `tests/data/stroke-order.test.ts`, `tests/core/strokes.test.ts`（追記）

**Interfaces:**
- Produces:
  - overrides の形: `{ "<字>": { "order"?: number[], "alt"?: number[][], "note": "…" } }`。`order` は KanjiVG の画の番号（0始まり）を学校の書き順に並べたもの。`alt` は学校で認められる別の書き順（並べ替え後の番号で）。どちらも全画の並べ替え（0..n-1 を1回ずつ）
  - build-strokes は `order` で `d` と `pts` を並べ替え、`alt` を `KanjiStrokes.alt` として書き出す
  - `KanjiStrokes` に `alt?: number[][]`。`parseStrokeSet` は alt の形（各要素が 0..n-1 の並べ替え）を確かめる
- 照らし合わせの進め方: 実装する人（AI）が、1・2年生の240字それぞれについて、KanjiVG の書き順（`.cache/kanjivg` の SVG の画の順番と、各画のはじまりの位置）が、学校で習う書き順（文部科学省「筆順指導の手びき」に基づく一般的な書き順）と合っているかを確かめる。合っていない字・2通り認められる字（例: 右・左の1画目、必 など）だけを overrides に書き、理由を note と STROKE-ORDER.md に書く。確信が持てない字は直さず、STROKE-ORDER.md の「要確認」に挙げる
  - `.cache/kanjivg` がなければ、計画3と同じ版（r20260714）を取り直す（`data/source/SOURCES.md` 参照）

- [ ] **Step 1: 失敗するテストを書く**
  - `stroke-order overrides are permutations of the kanji's strokes`（各 order・alt が 0..n-1 の並べ替え。字は1・2年生の字）
  - `build applies the order override and writes alt`（小さな偽の SVG で、order [1,0] → d と pts が入れ替わる）
  - `parseStrokeSet rejects an alt that is not a permutation`
- [ ] **Step 2: 失敗を確かめる** / FAIL
- [ ] **Step 3: build-strokes と strokes.ts を直す**
- [ ] **Step 4: 240字を照らし合わせ、overrides と STROKE-ORDER.md を書き、`npm run strokes -- .cache/kanjivg 1`・`2` で作り直す**
- [ ] **Step 5: 通るのを確かめる** — 全体も PASS（acceptance は画の順を問わないので変わらない）
- [ ] **Step 6: コミット** — `git commit -m "feat: school stroke order overrides for grades 1-2"`

> 実行する人へ: このタスクのレビューは、コードのレビューとは別に、もう1人のAIに overrides と STROKE-ORDER.md の中身（学校の書き順と合っているか）を確かめさせる（例文と同じ二重チェック）。

---

### Task 4: 書き順つきの1本判定（core/handwriting/trace.ts）

**Files:**
- Create: `src/core/handwriting/trace.ts`
- Modify: `src/core/handwriting/config.ts`（しきい値）
- Test: `tests/core/handwriting/trace.test.ts`, `tests/core/handwriting/trace-acceptance.test.ts`

**Interfaces:**
- Consumes: `KanjiStrokes`（`pts` はなぞる枠と同じ 0〜1 の座標、`alt?`）、`resample`, `strokeLength` など `geometry.ts`
- Produces:
  - `nextStrokes(model: KanjiStrokes, done: number[]): number[]` — 書き順（本来の順と alt のどれか）で、`done` の次に書いてよい画の番号。done がどの順番の先頭とも合わなければ本来の順で続ける
  - `type TraceResult = { ok: true; stroke: number } | { ok: false; reason: 'far' | 'order' | 'direction' | 'tiny' }`
  - `judgeTraceStroke(drawn: Point[], model: KanjiStrokes, done: number[]): TraceResult`
    - 位置はそろえない（手本の上をなぞるので、その場所で比べる）
    - 次に書いてよい画のどれかと、向きを含めて（始点→終点の向きのまま）近ければ ok
    - 逆向きなら近い → `direction`
    - 次に書いてよい画とは遠いが、まだ書いていない別の画とは近い → `order`
    - どれとも遠い → `far`。点のように短すぎる（手本の画が短くないのに）→ `tiny`
  - しきい値は config.ts に `TRACE_*` として置き、理由をコメントに書く
- [ ] **Step 1: 失敗するテストを書く**
  - `accepts the next stroke drawn on top of the model`（三 の1画目）
  - `rejects a stroke drawn backwards as direction`（一 を右から左）
  - `rejects a later stroke as order`（三 で3画目を先に）
  - `rejects a stroke far from every stroke as far`
  - `accepts either order listed in alt`（alt [[1,0,2]] の偽データで、1画目に画1を書いても ok）
  - acceptance（決まった乱数、1・2年生の全字、計画2の `tests/handwriting/distort.ts` の考え方で1本ずつ崩す: 位置 ±0.03、揺れ、長さ ±15%、傾き ±8°）: `accepts at least 98% of slightly distorted correct strokes`、`rejects at least 99% of reversed strokes`（長さが短すぎない画のみ）、`rejects at least 99% of strokes drawn out of order`（次の画のかわりに、形が違う未記入の画を書く）。どの字も「正しい線」の通る割合は 90% 以上。全体で 60 秒以内
- [ ] **Step 2: 失敗を確かめる** / FAIL
- [ ] **Step 3: 実装し、しきい値を調整する**（記録を config.ts のコメントに）
- [ ] **Step 4: 通るのを確かめる** — PASS
- [ ] **Step 5: コミット** — `git commit -m "feat: stroke-by-stroke trace judge with stroke order"`

---

### Task 5: 書き順つきのなぞり枠（TracePad）と、じゆうれんしゅうへの組み込み

**Files:**
- Create: `src/ui/TracePad.tsx`, `src/ui/TracePad.css`
- Modify: `src/ui/screens/PracticeDetail.tsx`, `src/audio/songs.ts`, `src/audio/sound.ts`（効果音 `snap`・`strokeMiss` を足す）
- Test: `tests/ui/TracePad.test.tsx`, `tests/ui/practice.test.tsx`（追記）, `tests/audio/sound.test.ts`（追記）

**Interfaces:**
- Consumes: `judgeTraceStroke`, `nextStrokes`（Task 4）、`AppContextValue.sound`
- Produces:
  - `<TracePad model={KanjiStrokes} onDone={(r: { mistakes: number; assisted: boolean }) => void} key=… />`
    - うすい手本の上に、次に書く線を光らせ、書きはじめに●と向きの矢印
    - 指を離すと `judgeTraceStroke`。ok → `snap` 音、書いた線が 0.15〜0.25 秒で手本の線に重なるアニメーション（書いた点を手本の点へ補間）→ 手本の色で確定。だめ → `strokeMiss` 音、赤く光って 0.4 秒で消える
    - 同じ画で3回続けてだめ → その画を光らせて自動で書き足す（assisted true）
    - 全画を書いたら `onDone`（mistakes = まちがいの回数）
    - 「もういちど」（最初から）ボタン
  - `Se` に `'snap' | 'strokeMiss'` を足す（短く、気持ちよい音）
  - PracticeDetail の「てほん あり」を TracePad に置きかえる（終わったら「〇 できた！」か「✕ まちがいが あったよ」と「もういちど」）。「てほん なし」は今のまま
- [ ] **Step 1: 失敗するテストを書く**（pointer イベントで手本の点をなぞる。jsdom の getBoundingClientRect を 300×300 にする既存の作法に合わせる）
  - `highlights the next stroke and snaps a correct stroke`（1画目を光らせ、正しくなぞると snap が鳴り、2画目が光る）
  - `rejects an out-of-order stroke and asks for the same stroke again`
  - `auto-completes a stroke after three misses and reports assisted`
  - `reports zero mistakes when every stroke is right the first time`
  - `practice with the model uses the stroke-order tracing`
- [ ] **Step 2: 失敗を確かめる** / FAIL
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 通るのを確かめ、画面を見る** — PASS。360×640 の画面で なぞり枠・ボタンが見えること（計画4 Task 6 と同じ撮り方）
- [ ] **Step 5: コミット** — `git commit -m "feat: stroke-order tracing pad with snapping"`

---

### Task 6: 書きの答え合わせを横に並べる

**Files:**
- Modify: `src/ui/HandwritingFeedback.tsx`, `src/ui/KanjiOverlay.tsx`（または新しい `KanjiSideBySide.tsx`）、css
- Test: `tests/ui/KanjiOverlay.test.tsx`（または新規）, `tests/ui/writingTest.test.tsx`（追記）

**Interfaces:**
- Consumes: `JudgeResult`（`badStrokes` は手本の画の番号、`matches[手本の画] = 書いた画`）
- Produces: `<KanjiSideBySide model drawn badStrokes matches />` — 左「かいた じ」（書いた線。`matches` で対応する書いた画を赤）、右「おてほん」（手本。同じ画に印）。HandwritingFeedback はこれを使う
- [ ] **Step 1: 失敗するテストを書く** — `shows the drawn character and the model side by side, not overlaid`（2つの枠と見出し）、`marks the drawn stroke matched to a bad model stroke in red`
- [ ] **Step 2: 失敗を確かめる** / FAIL
- [ ] **Step 3: 実装する**（360px 幅で2つが横に並ぶ大きさ。stroke-count のときは対応がないので赤なし）
- [ ] **Step 4: 通るのを確かめる** — PASS
- [ ] **Step 5: コミット** — `git commit -m "feat: show the written answer beside the model"`

---

### Task 7: ステージ画面・ステージの詳細・ホームのメニュー

**Files:**
- Create: `src/ui/screens/StageList.tsx`, `src/ui/screens/StageDetail.tsx`, `src/ui/useStages.ts`, `src/ui/ExpBar.tsx`
- Modify: `src/App.tsx`, `src/ui/AppContext.tsx`（stages を読み込む）, `src/ui/screens/Home.tsx`, `src/ui/screens/MonsterScreen.tsx`, `tests/ui/testContext.ts`
- Test: `tests/ui/stages.test.tsx`, `tests/ui/home.test.tsx`（または App.test 追記）, `tests/ui/monsterScreen.test.tsx`（直す）

**Interfaces:**
- Consumes: `GradeStages`, `loadStages`（Task 1）、`getStageProgress`, `allStageProgress`, profile.exp（Task 2）、`expProgress`, `levelOfExp`, `evolutionOf`（Task 1）
- Produces:
  - `AppContextValue.stages: GradeStages[]`（buildContext で読む。テストの既定は1年2ステージほどの小さな偽データ）
  - ルート: `/stages`（一覧）、`/stages/:id`（詳細）。どちらも RequireMonster の中
  - `<ExpBar exp={number} />` — `Lv.○`、バー、「しんかまで あと ○ けいけんち」／「さいごの すがた」
  - ホーム: いちばん上に大きな「ステージ」、その下に「じゆうれんしゅう」（今の /practice）・「がくねんテスト」（今の /test）・「モンスター」・「きろく」。モンスターの下に ExpBar（「おぼえた かんじ」の表示はやめる）
  - 一覧: 学年ごとにステージのボタン（クリアは★、番号）。最後にボス（鍵つきなら「ステージを ぜんぶ クリアすると ちょうせん できるよ（あと ○こ）」）
  - 詳細: 10字、「れんしゅう」（さいこう ○/10）・「よみテスト」（さいこう ○てん、100なら★）・「かきテスト」（同じ）。ボスの詳細は「ちょうせん」だけ
  - モンスター画面: ExpBar、学年ごとの★の数（○/8）とボスのクリア
  - レベル表示はすべて `levelOfExp(profile.exp)`、絵は `evolutionOf(profile.exp)` の段階（`monsterArt` を段階で引けるよう `monsterArtByStage(m, species, stage)` を art.ts に足す）
- [ ] **Step 1: 失敗するテストを書く**
  - `lists stages per grade with stars for cleared ones`
  - `locks the boss until every stage of the grade is cleared and says how many are left`
  - `stage detail shows the ten kanji and the best scores`
  - `home shows the stage button first and the exp bar instead of learned kanji`
  - `monster screen shows stars per grade`
- [ ] **Step 2: 失敗を確かめる** / FAIL
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 通るのを確かめる** — 全体 PASS（計画4のホーム・モンスター画面のテストは新しい表示に直す）
- [ ] **Step 5: コミット** — `git commit -m "feat: stage list, stage detail, exp bar and new home menu"`

---

### Task 8: ステージの練習（10字・パワーアップ・結果）

**Files:**
- Create: `src/ui/screens/StagePractice.tsx`, `src/ui/PowerUp.tsx`, `src/ui/PowerUp.css`
- Modify: `src/App.tsx`（`/stages/:id/practice`）, `src/audio/songs.ts`・`sound.ts`（`powerUp`, `practiceResult1`〜`3` を足す）
- Test: `tests/ui/stagePractice.test.tsx`

**Interfaces:**
- Consumes: `TracePad`（Task 5）、`findStage`、`recordPractice`（Task 2）、`useMonster`、`evolutionOf`
- Produces: 画面 `/stages/:id/practice`
  - 上に自分のモンスター（戦わない）。1字ごとに: 字・読み・例文1つ・TracePad。`onDone` で mistakes 0 かつ assisted false なら「せいこう」。パワーアップ演出（モンスターが光る・オーラが大きくなる。せいこうのほうが派手）と `powerUp` 音、「つぎへ」
  - 「○ / 10 もじめ」「せいこう ○」を表示
  - 終わったら「10もじ中 ○もじ せいこう！」と3段階の演出（0〜3: 小さな光、4〜7: 中、8〜10: 画面いっぱいの光と特別な音）、`recordPractice`。「もういちど」「ステージへ」
- [ ] **Step 1: 失敗するテストを書く**
  - `practices the ten kanji of the stage in order`
  - `counts a kanji as success only without mistakes`（TracePad をテスト用に置きかえられるよう、prop か context で差しかえ口を作る）
  - `shows the success count with the tier effect at the end and records the best`
- [ ] **Step 2: 失敗を確かめる** / FAIL
- [ ] **Step 3: 実装する**（`prefers-reduced-motion` では動きを止め、色だけ）
- [ ] **Step 4: 通るのを確かめる** — PASS
- [ ] **Step 5: コミット** — `git commit -m "feat: stage practice with power-up effects"`

---

### Task 9: ステージのテスト・クリア・経験値の結果画面

**Files:**
- Create: `src/ui/screens/StageTest.tsx`
- Modify: `src/core/testSession.ts`（`SessionQuestion.type?`）, `src/ui/useTestRunner.ts`, `src/ui/screens/ReadingTest.tsx`・`WritingTest.tsx`（問題を作る部分と表示を、ステージでも使えるよう共通化）, `src/ui/TestBattle.tsx`・`BattleArena.tsx`（HP の問題数）, `src/ui/screens/TestResult.tsx`, `src/ui/screens/Records.tsx`, `src/core/monster.ts`（`learnedChars` などの成長の計算をやめる）, `src/audio/*`（`stageClear` 音）
- Test: `tests/ui/stageTest.test.tsx`, `tests/ui/testResult.test.tsx`（直す）, `tests/ui/readingTest.test.tsx`・`writingTest.test.tsx`（直す）

**Interfaces:**
- Consumes: `recordStageTest`（Task 2）、`STAGE_EXP`, `levelOfExp`, `evolutionOf`, `expProgress`（Task 1）、`ExpBar`（Task 7）
- Produces:
  - ルート `/stages/:id/read`・`/stages/:id/write`。そのステージの字を1回ずつ（字ごとに例文を苦手度の重みで1つ。字の順はシャッフル）。読みは選択肢、書きは書く枠（Task 6 の答え合わせ）
  - 対戦: 敵はその学年の敵から1体。HP = 問題数。全問正解のときだけ「たおした！」
  - 結果画面: 点数。終わったら `recordStageTest(id, type, score, STAGE_EXP[grade], now)`。clearedNow なら「ステージクリア！ ＋○ けいけんち」と `stageClear` 音、続けて `levelOfExp`・`evolutionOf` の before/after でレベルアップ・進化の演出、ExpBar。clearedNow でなければ、もう片方のテストがまだなら「つぎは よみテストで 100てんを とろう」のような案内
  - `Growth` は `{ expBefore: number; expAfter: number }` に変える。がくねんテストでは growth は出さない（経験値は入らない）。計画4の `raiseMaxLearned` を呼ぶ処理と「覚えた漢字の数」によるレベルの計算をやめる
  - `TestRecord` に `kind: 'stage'` と `stageId`。きろく画面で「1ねん ステージ3 よみ」と出す
- [ ] **Step 1: 失敗するテストを書く**
  - `asks each kanji of the stage exactly once`
  - `enemy HP has as many hits as questions and is defeated only with all correct`
  - `shows stage clear and the exp when the second test reaches 100`（store に read 100 を入れておき、書きテストで全問正解 → 「ステージクリア！」「＋100」）
  - `does not give exp again on a second clear`
  - `shows level up and evolution from exp before and after`
  - `grade tests no longer change the level`
- [ ] **Step 2: 失敗を確かめる** / FAIL
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 通るのを確かめる** — 全体 PASS
- [ ] **Step 5: コミット** — `git commit -m "feat: stage tests, stage clear and exp on the result screen"`

---

### Task 10: ボスステージ

**Files:**
- Create: `src/core/boss.ts`, `src/ui/screens/BossTest.tsx`, `public/art/bosses/g1.svg`, `public/art/bosses/g2.svg`, `docs/superpowers/specs/art-samples/catalog-bosses.html`
- Modify: `public/art/art-manifest.json`（`bosses`）, `src/core/art.ts`（`bossArt(m, grade): ArtEntry`、なければ fallbackEnemy）, `src/App.tsx`（`/stages/:id/boss`）, `src/audio/songs.ts`・`sound.ts`（BGM `boss`）
- Test: `tests/core/boss.test.ts`, `tests/ui/bossTest.test.tsx`, `tests/data/art-files.test.ts`（追記）, `tests/core/art.test.ts`（追記）

**Interfaces:**
- Consumes: `QuestionStat`（`wrong`, `weakness`, `type`, `char`）、`recordBoss`（Task 2）、`bossExp`（Task 1）、Task 9 の共通化したテストの部品
- Produces:
  - `pickBossQuestions(chars: string[], stats: QuestionStat[], n: number, rng: Rng): { char: string; type: QuestionType }[]`
  - ボスのテスト: 10問、読み/書きがまざる。敵はボス（大きめに表示）、HP 10。全問正解で「たおした！」と「ボス クリア！ ＋○ けいけんち」、レベルアップ・進化
  - ボスの絵: 左向き、viewBox `0 0 300 200`、透明の背景。1年生: 大きな鬼の親分のような、2年生: 雷をまとう大きな獣や竜のような姿（強そうだが怖すぎない）。対応表の `bosses: { "1": {file, name}, "2": {…} }`
- [ ] **Step 1: 失敗するテストを書く**
  - `picks the kanji with the most wrong answers first`（wrong の合計順）
  - `breaks ties by weakness and fills up to ten with the rest at random`
  - `chooses read or write by which has more wrong answers`
  - `works with no wrong answers at all`（全部ランダムで10問）
  - `boss test mixes reading and writing questions and clears only with all correct`
  - art: `has a boss for grades 1 and 2`、`bossArt falls back for a grade without a boss`
- [ ] **Step 2: 失敗を確かめる** / FAIL
- [ ] **Step 3: 実装し、ボスの絵を描いて一覧ページを作る**（計画4 Task 4 と同じく、ヘッドレスの Edge で一覧を撮って自分で見て直す）
- [ ] **Step 4: 通るのを確かめる** — 全体 PASS、`npm run build` も通る
- [ ] **Step 5: コミット** — `git commit -m "feat: boss stage with mixed questions and boss art"`
