# エレモン 計画7：遊び方の見直し Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** がくねんテスト・じゆうれんしゅうをなくし、練習クリアでテスト解禁・捕獲率アップ、練習の経験値、2回目以降の経験値10%、確率の引き下げ、ボスの色ちがいを入れる。

**Architecture:** 計算は `src/core/growth.ts`、記録は `src/storage/db.ts`（stageProgress の bestPractice をクリア判定に使う。新しい表は不要）。色ちがいは art-manifest の新しいモンスター（kind `boss`、`variantOf`）として追加し、絵はスクリプトで色相を変えて作る。

**Spec:** `docs/superpowers/specs/2026-12-16-kanzy-rules-v2-design.md`

## Global Constraints
- 練習クリア = せいこう数 ≥ ceil(字数 × 0.8)（10字なら8）
- 練習の経験値 = せいこう数 × ceil(EXP_PER_CORRECT[学年] / 2)
- 2回目以降は経験値 × 0.1（切り上げ、最低1。ボーナスは初回だけ）: 練習=そのステージの練習がクリア済み、テスト=その種類で一度100点、ボス=クリア済み
- 捕獲確率: ステージ 40%（そのステージの練習クリア済みなら 65%）、ボス 15%。倒したとき（全問正解）だけ
- ボスの捕獲が成功したとき、さらに 10% で色ちがい（s1 / s2 を半々）。色ちがいは id `<ボスid>-s1` / `-s2`、図鑑で元のボスの横、総数に入る
- がくねんテスト・じゆうれんしゅうの画面とルートは消す（`/test…`、`/practice…`）。ホームのメニューからも消す。きろくの表示は残す
- 最初にえらぶ画面: 1段階目の絵、名前を絵の上
- 画面の文言はひらがな中心。UTF-8（BOMなし）・LF。360×640 で主なボタンが見える

## Review Focus
1. 練習をクリアしていないステージのテストを URL で直接開く → 練習へ案内（テストは始まらない）
2. 今までの記録（bestPractice）でクリア扱いになる人 → 練習をやり直さなくてもテストできる
3. 2回目以降の 10% が、初クリアの回そのものには掛からない（クリアした回は満額）
4. 色ちがいは捕獲が成功したときだけ、結果画面で初めて明かす（戦闘中はふつうの色）
5. 図鑑の総数・影が色ちがいを含めて正しい

---

### Task 1: ルールの計算と記録
**Files:** `src/core/growth.ts`, `src/storage/db.ts`（必要なら）, tests
- `catchChance('stage', correct, total, { practiceCleared })` → 0.4 / 0.65、`'boss'` → 0.15。`'grade'` は消す
- `practiceCleared(bestPractice, charCount): boolean`、`practiceExp(grade, successes)`、`repeatExp(amount)`（×0.1 切り上げ、最低1）、`SHINY_CHANCE = 0.1`、`rollShiny(rng): 's1' | 's2' | null`
- テスト: 値・境界（8/10 で true、7/10 で false、12字なら 10）、10% の切り上げと最低1、確率
- コミット: `feat: rules v2 math (practice clear, repeat exp, lower catch, shiny)`

### Task 2: 画面と流れ
**Files:** `src/App.tsx`, `Home.tsx`, `StageDetail.tsx`, `StagePractice.tsx`, `StageTest.tsx`, `BossTest.tsx`, `useTestRunner.ts`, `TestResult.tsx`, `CatchScene.tsx`, `ChooseMonster.tsx`, 消す: `ReadingTest.tsx`/`WritingTest.tsx`（がくねん用の入口）・`GradeSelect`/`TestTypeSelect`/`PracticeList`/`PracticeDetail`（使われなくなるもの）, `src/audio/*`（色ちがいの効果音）, tests
- ステージの詳細: 練習クリア前はよみ・かきテストを押せない（「れんしゅうを クリアすると ちょうせん できるよ（8もじ いじょう せいこう）」）。クリア済みなら「れんしゅう クリア！ なかまに なりやすさ アップ」
- テストの URL を直接開いても、練習未クリアならステージの詳細へ戻す
- 練習の結果: 経験値（初回クリアまでは満額、クリア済みなら10%）を連れている子に。結果画面に「＋N けいけんち」とレベルアップ
- テスト・ボス: 2回目以降 10%、捕獲確率は新しい値、ボス捕獲成功時は色ちがい抽選→結果画面で明かす演出
- ホーム: ステージ・ずかん・モンスター・きろく（がくねんテスト・じゆうれんしゅうを消す）
- 最初にえらぶ画面: 1段階目の絵、名前が上
- テスト: Review Focus 1〜4
- コミット: `feat: practice gates tests, practice exp, repeat exp, shiny bosses; remove grade tests and free practice`

### Task 3: 色ちがいの絵と図鑑
**Files:** `scripts/make-shiny-art.mjs`（新規、npm script `shiny`）, `public/art/art-manifest.json`, `public/art/generated/*-s1-*.webp`, `src/core/art.ts`（`variantOf` を読む・図鑑の並び）, `Zukan.tsx`, README, tests
- 各ボスの forms を sharp で色相回転（s1: +120°, s2: −120° 程度、見て分かる違い）して WebP を作り、manifest に `{ id: "g1-boss-s1", name: "<名前>（いろちがい）", kind: "boss", grade, variantOf: "g1-boss", forms: [...] }` を足す
- `pickEnemy` / `bossOf` は色ちがいを返さない（戦う相手にならない）
- 図鑑: ボスの横に色ちがい2つ。総数 = 44 + 8 = 52
- コミット: `feat: shiny boss variants (art + picture book)`
