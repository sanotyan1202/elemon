# エレモン: 地の文に ならった漢字（計画）

spec: docs/superpowers/specs/2026-12-17-elemon-kanji-text-design.md

## しくみ
- 書き方: 語ごとの 印 `{漢字の 形|よみ}`（例 `{読み|よみ}`・`{進化|しんか}`・`{本当|ほんとう}に`）。
  印の 外は そのまま。印の 中の 漢字が ぜんぶ ならった 漢字なら 形、1つでも まだなら よみ（まぜ書きしない）。
- src/core/kanjiText.ts
  - `kanjify(text, learned)` / `plainText(text)`（= ならった 漢字 なし）
  - `learnedKanji(gradeMap, grades)`・`clearedBossGrades(stages, progress)`
  - `annotationsOf(text)`・`readingFits(surface, reading, readings)`（よみの けんさ）
- src/ui/KanjiText.tsx: `LearnedKanjiProvider`（HashRouter の 中。store の ステージの きろくから ボスを たおした
  ワールドを 1回 計算し、画面が かわったとき と `refresh()` で 計算しなおす）、`useKanjiText()` → `t(text)`。
  provider が ない ときは ならった 漢字 なし（今と おなじ）。
- 画面の 文・labels・habitat・art-manifest の description / evolveNotes を 印つきに 書きかえ、表示で `t()` を とおす。
  aria-label・ログイン／アカウント／ポリシー／クレジット／例文は さわらない。

## よみの まちがいを ふせぐ
- tests/core/kanjiText.test.ts: 単体（ならった／まだ／まぜ／ふりがな なし）。
- tests/data/kanjiAnnotations.test.ts: src/** と art-manifest の すべての 印について
  - 印の 中の 漢字は ぜんぶ 小学校の 漢字（kanji-grades.json）
  - よみが 各 漢字の 小学校の よみ（grade*.json の readings。extraReadings は つかわない）の つなぎで 説明できる
    （連濁・促音は ゆるす。熟字訓は 小さな 表で だけ）
- 書きかえの 前後で、印を よみに もどした 文が 元の ひらがなの 文と おなじ（scratchpad の スクリプトで git の 元と 比べる）。

## 手順（TDD・小さく commit）
1. core/kanjiText + 単体テスト
2. LearnedKanjiProvider + useKanjiText + UI テスト（ボス 前後で かわる）
3. 画面ごとに 印を つける（labels/habitat → 各 screen → battle まわり）
4. art-manifest の description / evolveNotes
5. 印の 全件けんさテスト、元の 文との 比較、全テスト
