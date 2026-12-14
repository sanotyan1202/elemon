# kanzy 計画3：1,026字の全データ Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 小学校で習う漢字1,026字すべての「学年・小学校で習う読み・画数・線データ・例文」を揃え、全学年で読みテスト・書きテスト・練習が動くようにする。あわせて、形の似た字を書きの判定で区別できるようにし、出典ページを付ける。

**Architecture:** 元データ（文部科学省の配当表・音訓割り振り表、KanjiVG）をスクリプトで `data/source/kanji-master.json` に変換し、これを正とする。例文は学年ごとにAI（実装担当のエージェント）が下書きし、`npm run check-data`（機械チェック）を通したうえで、レビュー担当（別のAI）が内容を確認する。アプリが読む `public/data/grade{n}.json` と `strokes-g{n}.json` はスクリプトで生成する。

**Tech Stack:** 計画1・2と同じ。PDF からの表の取り出しには `pdfjs-dist`（devDependency、スクリプト内だけ）を使う。

**Spec:** `docs/superpowers/specs/2026-12-14-kanzy-design.md`（§2, §5, §6.3, §6.4, §7）。持ち越し: `docs/superpowers/plans/2026-12-14-kanzy-1-followups.md`（計画3の項）、`docs/superpowers/plans/2026-12-14-kanzy-2-followups.md`

## Global Constraints

- 収録: 学年別漢字配当表（2020年度施行）の1,026字。学年ごとの字数は 1年80・2年160・3年200・4年202・5年193・6年191
- 出題する読みは「小学校で習う読み」（常用漢字表の音訓、および音訓の小・中・高等学校段階別割り振り表の「小」）に限る。読みはひらがな（音読みもひらがな）
- 熟字訓（今日・上手など）は出題しない
- 例文: 1字につき、小学校で習う読みごとに1〜3件。合計で数千件。下書きはAI。人の確認はしない（AIの二重チェックのみ）
- 例文は、その学年までに習う漢字で書けるものを優先。それより上の学年の漢字を含む部分は segment の `r` でひらがな表示される（計画1の仕組み）
- 書き問題で答えが一つに決まること（同じ読みの別の漢字が入らない文脈）。学年に合った言葉であること
- 画数は KanjiVG と学校で習う画数が一致すること。食い違いは自動で直さず、ビルドを止めて報告する
- 書きの判定: 「別の字は✕」を、形の似た同じ画数の字の組にも当てはめる。ただし「大人が普通に書いた字は必ず〇」が優先
- 出典表示: KanjiVG（CC BY-SA 3.0）、文部科学省の配当表・割り振り表。アプリ内に出典ページを置く
- 学年ごとの JSON は 2 MiB 未満（Workbox の事前キャッシュ上限）。ネットなしで全学年が動く
- 識別子・コードは英語、画面の文言は日本語。ファイルは UTF-8（BOMなし）・LF

## Review Focus

1. **送り仮名のある訓読み**（上がる・生きる・明るい など）→ 読み問題で「あ」だけを4択にしない。漢字＋送り仮名を強調し、「あがる」のように送り仮名まで含めた読みで答える。→ Task 4 のテスト
2. **書き問題の答えが一つに決まらない例文**（例: 「（かみ）を おる」→ 紙・髪…）→ `check-data` が同じ学年以下に同じ読みの漢字がある例文を「要確認」として一覧に出し、レビューで文脈を確認する。→ Task 3 のテスト、Task 5〜10 のレビュー
3. **例文に答えの漢字そのものが別の場所で出ている**（例: 「山に のぼる 山みち」で山を問う）→ `check-data` がエラーにする。→ Task 3 のテスト
4. **似た字**（土/士、未/末、午/牛、矢/失、千/干、刀/力、己/巳、天/夫）→ 互いの手本で書くと✕。→ Task 11 のテスト
5. **データの無い学年を選ぶ**（生成途中など）→ 「じゅんびちゅう」と出し、押せない。→ Task 12 のテスト

---

## File Structure

```
data/source/                      元データ（コミットする）
  mext-haitou-2020.pdf / mext-onkun.pdf   取得した原本（出典として保管）
  kanji-master.json               1,026字: {char, grade, strokeCount, readings[]}
  examples/grade{n}.json          学年ごとの例文（AIの下書き→チェック済み）
  confusables.json                形の似た字の組
scripts/
  build-master.mjs                PDF → kanji-master.json
  build-strokes.mjs               （既存）全学年・16点・食い違いで停止
  build-grades.mjs                master＋examples → public/data/grade{n}.json, kanji-grades.json
  check-data.mjs                  機械チェック（npm run check-data）
public/data/grade{1..6}.json, strokes-g{1..6}.json, kanji-grades.json
src/core/types.ts                 Example.okurigana を追加
src/core/sentence.ts, choices.ts  送り仮名対応
src/core/handwriting/judge.ts, config.ts   似た字対策
src/ui/screens/Credits.tsx        出典ページ
src/ui/screens/GradeSelect.tsx    データの無い学年は じゅんびちゅう
```

---

### Task 1: 漢字の原簿（kanji-master.json）

**Files:**
- Create: `scripts/build-master.mjs`, `data/source/mext-*.pdf`, `data/source/kanji-master.json`, `tests/data/master.test.ts`
- Modify: `package.json`（`"master": "node scripts/build-master.mjs"`、devDependency `pdfjs-dist`）, `THIRD_PARTY.md`（文部科学省の資料）

**Interfaces:**
- Produces: `data/source/kanji-master.json`: `{ char: string; grade: Grade; strokeCount: number; readings: string[] }[]`（1,026件）
  - `readings` は小学校で習う読みだけ。送り仮名のある訓読みは `.` で区切る（例: `"あ.がる"`, `"い.きる"`, `"うえ"`）。音読みはひらがな。
  - `strokeCount` は KanjiVG の画数（Task 2 と同じ値）。

- 原本: 文部科学省「学年別漢字配当表」（2020年度施行の小学校学習指導要領 別表）と「音訓の小・中・高等学校段階別割り振り表」の PDF を取得して `data/source/` に保存。表の取り出しは `pdfjs-dist` のテキスト抽出で行い、手で写さない。
- 取り出しに失敗する部分（表の崩れなど）は、件数チェックで必ず検出できるようにし、直し方を報告に書く。

- [ ] **Step 1: テストを書く** `tests/data/master.test.ts`
  - 合計1,026字、学年ごと 80/160/200/202/193/191、重複なし
  - 2020年の学年移動の確認: 「茨」「媛」「阜」「埼」…（都道府県の20字）が4年生にある
  - 読みのサンプル（割り振り表で「小」の読み）: 上 → `"じょう"`, `"うえ"`, `"あ.がる"`, `"のぼ.る"` を含む／生 → `"せい"`, `"い.きる"`, `"う.まれる"` を含む／「小」でない読み（例: 上の `"しょう"`）は含まない。実装時に割り振り表の原本でこの期待値を確かめ、違っていれば原本に合わせてテストを直し報告する
  - 全字に読みが1つ以上、全読みがひらがなと `.` だけ
- [ ] **Step 2:** FAIL → **Step 3:** 実装し `npm run master` で生成 → **Step 4:** PASS
- [ ] **Step 5:** Commit `feat: kanji master list from MEXT tables`

---

### Task 2: 全学年の線データ

**Files:**
- Modify: `scripts/build-strokes.mjs`, `tests/core/strokes.test.ts`, `src/core/strokes.ts`（必要なら）
- Create: `public/data/strokes-g{2..6}.json`（g1 も作り直し）

**Interfaces:**
- Consumes: `kanji-master.json`
- `node scripts/build-strokes.mjs <kanjiDir> <grade>` は `kanji-master.json` を読む。点数を **16** にする（判定は16点に再サンプリングするため）。
- 画数が master と食い違ったら、その漢字の一覧を出して **終了コード1で止まる**（自動で直さない）。SVG が無ければ漢字名を出して止まる。`main()` は直接実行されたときだけ動く。

- [ ] **Step 1: テストを書く**: 全学年の `strokes-g{n}.json` に master のその学年の字がすべてあり画数一致／各ファイル 2 MiB 未満／各画16点
- [ ] **Step 2:** FAIL → **Step 3:** 実装・全学年生成（食い違いがあれば止めて報告：DONE_WITH_CONCERNS）→ **Step 4:** PASS（判定の受け入れテストも通ること）
- [ ] **Step 5:** Commit `feat: stroke data for all grades (16 points)`

---

### Task 3: データの機械チェック（check-data）と生成スクリプト

**Files:**
- Create: `scripts/check-data.mjs`, `scripts/build-grades.mjs`, `tests/data/check-data.test.ts`
- Modify: `package.json`（`"check-data"`, `"grades"`）, `src/core/data.ts`（`parseGradeData` の検証強化）

**Interfaces:**
- この Task で `src/core/types.ts` の `Example` に `okurigana?: string` と `allowSoundChange?: true` を **型だけ** 追加する（表示・選択肢の対応は Task 4）。
- `data/source/examples/grade{n}.json`: `Example[]`
- `build-grades.mjs <grade>`: master と examples から `public/data/grade{n}.json` を作り、全学年の `kanji-grades.json` を作る。
- `check-data.mjs [grade]`: エラー（終了コード1）と要確認（一覧のみ）を出す。

エラー（必ず直す）:
- 例文の `char` が master のその学年にない／例文IDの重複
- target の segment がちょうど1つで1字、`r === targetReading`
- `targetReading`（＋`okurigana`）が、その字の読み（`.` を外した形）のどれかから作れない（音の変化は `allowSoundChange: true` を例文に付けた場合だけ許す：促音・連濁・半濁音）
- 漢字を含む segment に `r` がない
- 例文に target 以外の位置で同じ漢字が出ている（Review Focus 3）
- master にない漢字が例文に出ている（kanji-grades.json の範囲外）
- 熟字訓の一覧（今日・明日・昨日・上手・下手・大人・一人・二人・七夕・時計・眼鏡・友達・部屋・真っ赤・真っ青・八百屋・迷子・博士 等、付表の語）を target を含む語として使っている
- 1字あたりの例文が、小学校で習う読みのどれかについて0件（全読みを1件以上カバー）

要確認（エラーにしない、レビューで見る）:
- 書き問題で、同じ学年以下に同じ読みの別の漢字がある（Review Focus 2）→「同音: 紙/神/上」
- その学年より上の学年の漢字が3字以上入っている例文
- 例文の長さが 20 文字を超える

- [ ] **Step 1: テストを書く**（小さな master と examples を tests 内に用意して、各エラー・要確認が1件ずつ出ることを確かめる）
- [ ] **Step 2:** FAIL → **Step 3:** 実装 → **Step 4:** PASS
- [ ] **Step 5:** `parseGradeData` も「char が kanji にある」「ID重複なし」「漢字 segment に r」を検証する（アプリ側の最後の守り）
- [ ] **Step 6:** Commit `feat: data checker and grade builder`

---

### Task 4: 送り仮名のある読みの出題

**Files:**
- Modify: `src/core/types.ts`, `src/core/sentence.ts`, `src/core/choices.ts`, `src/ui/screens/PracticeDetail.tsx`, `src/ui/screens/ReadingTest.tsx`（表示のみ）、関連テスト, `public/data/grade1.json`（サンプルを新形式に）

**Interfaces:**
- `Example.okurigana`（Task 3 で型を追加済み）: target の直後にあり、その語に属するかな。例: 「上がる」なら `"がる"`。segments 上では target の次の segment の先頭にある。
- 読み問題: 強調するのは target＋okurigana。答えは `targetReading + okurigana`（例: 「あがる」）。
- `makeReadingChoices` は選択肢を「読み全体」で作る: 同じ字の他の読みは `.` を外した形（「のぼる」「うえ」）、他の字の読みも同様。重複なし・正解は1つ（計画1の規則のまま）。
- 練習画面の読み一覧は `あ（がる）` のように表示。
- 書き問題は変えない（（あ）がる）。

- [ ] **Step 1: テストを書く**
  - 「かいだんを 上がる」（target 上、targetReading あ、okurigana がる）の読み問題 → 強調されるのは「上がる」（target＋okurigana）、選択肢に「あがる」がちょうど1つ、「あ」単独は出ない（Review Focus 1）
  - 読み「のぼ.る」「うえ」を持つ字で、選択肢に「のぼる」が出る
  - 練習画面で「あ（がる）」と表示
  - 書き問題の表示は「（あ）がる」のまま
- [ ] **Step 2:** FAIL → **Step 3:** 実装 → **Step 4:** 全テスト PASS
- [ ] **Step 5:** Commit `feat: okurigana-aware reading questions`

---

### Task 5〜10: 例文（1年〜6年、1タスク1学年）

**Files（学年 n ごと）:**
- Create: `data/source/examples/grade{n}.json`
- Generate: `public/data/grade{n}.json`, `public/data/kanji-grades.json`（`npm run grades -- n`）

**作り方（実装担当のAIが行う）:**
- master のその学年の各字について、小学校で習う読みごとに例文を **1〜2件**（よく使う読みは2件、まれな読みは1件）。
- 例文は短く（目安 6〜15 文字）、その学年の子どもが国語の教科書や生活で目にする言葉。答えが一つに決まる文脈にする（「（かみ）に 字を かく」）。
- 例文中の漢字は、その学年までに習うものを優先。上の学年の漢字は使ってよいが segment に `r`。
- 50字ごとに区切って作り、そのたびに `npm run check-data -- n` を通す。
- 要確認の一覧（同音・上の学年の漢字・長さ）は、1件ずつ文脈を見直して直すか、問題ないと判断した理由を報告に書く。

**レビュー（別のAIによる二重チェック）:** 通常のレビューに加えて、レビュー担当は全例文を読み、①答えが一つに決まるか ②学年に合った自然な言葉か ③読みが正しいか（音の変化を含む）を確かめ、直すべき例文をIDで挙げる。

- [ ] **Step 1:** 例文を作る（50字ずつ、各回 check-data を通す）
- [ ] **Step 2:** `npm run check-data -- n` がエラー0
- [ ] **Step 3:** `npm run grades -- n` で生成、`npx vitest run` PASS（`parseGradeData` が全学年データで通るテストを含む）
- [ ] **Step 4:** Commit `feat: grade {n} example sentences`

Task 5 = 1年、Task 6 = 2年、Task 7 = 3年、Task 8 = 4年、Task 9 = 5年、Task 10 = 6年。

---

### Task 11: 似た字を書きの判定で区別する

**Files:**
- Create: `data/source/confusables.json`, `tests/core/handwriting/confusables.test.ts`
- Modify: `src/core/handwriting/judge.ts`, `config.ts`, `tests/core/handwriting/acceptance.test.ts`

**Interfaces:**
- `confusables.json`: `[string, string][]`（同じ画数で形の似た組。最低限: 土士 未末 午牛 矢失 千干 刀力 己巳 天夫 徒従 人入 右石 田由 日曰 王玉 大犬太 は画数が違えば除く）。1,026字の中にある字だけ。
- judge に、対応した線どうしの「始点・終点の位置のずれ（向きは問わない：近い方の組み合わせ）」の上限 `ENDPOINT_THRESHOLD` と、「長さの比」の下限 `LENGTH_RATIO_MIN` を加える（どちらかを超えたらその画は bad）。値は config。

- [ ] **Step 1: テストを書く**
  - confusables の各組で、一方の手本（ぶれなし＋MILD 10通り）をもう一方として判定 → 組ごとに **✕ 90% 以上**
  - 受け入れテストを **全学年** に広げる: MILD・REALISTIC とも、シード3つで、正しい字の〇が全体 98%／97% 以上、どの字も 88% 以上
  - 画数が同じ別の字の✕（全学年からランダムに 2,000 組）→ 99% 以上
  - 処理時間: 全受け入れテストで 30 秒以内
- [ ] **Step 2:** FAIL を確認 → **Step 3:** 判定に端点・長さ比を加え、しきい値を調整。**正しい字の基準を優先**し、両立しない組は止めて数値を報告（DONE_WITH_CONCERNS）
- [ ] **Step 4:** PASS → **Step 5:** Commit `feat: separate look-alike kanji in handwriting judge`

---

### Task 12: 出典ページ・全学年の選択・仕上げ

**Files:**
- Create: `src/ui/screens/Credits.tsx`, `tests/ui/credits.test.tsx`
- Modify: `src/App.tsx`（`/credits`）, `src/ui/screens/Home.tsx`（下に小さく「しゅってん」リンク）, `src/ui/screens/GradeSelect.tsx`, `tests/ui/*`

- 出典ページ: KanjiVG（Ulrich Apel、CC BY-SA 3.0、URL、「点列に変換して利用」）、文部科学省「学年別漢字配当表」「音訓の小・中・高等学校段階別割り振り表」。大人向けの文言でよい。
- GradeSelect: `public/data/grades.json`（`{ available: Grade[] }`、`build-grades` が出力）を読み、無い学年は「じゅんびちゅう」で押せない（Review Focus 5）。全学年そろっていれば全部押せる。
- `npm run build` 後、`dist/sw.js` に全学年の grade/strokes JSON が入り、各 2 MiB 未満であることを確認。

- [ ] **Step 1: テストを書く**: 出典ページに KanjiVG と CC BY-SA 3.0 の文字／`available: [1,2]` のとき 3〜6年が「じゅんびちゅう」で disabled
- [ ] **Step 2:** FAIL → **Step 3:** 実装 → **Step 4:** PASS、build 確認
- [ ] **Step 5:** Commit `feat: credits page and grade availability`
