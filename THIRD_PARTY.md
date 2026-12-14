# Third-party data

## KanjiVG

- Author: Ulrich Apel (and KanjiVG contributors)
- License: Creative Commons Attribution-ShareAlike 3.0 (CC BY-SA 3.0)
- URL: https://kanjivg.tagaini.net/ / https://github.com/KanjiVG/kanjivg (release r20260714)
- Modification: stroke paths were converted into 32-point polylines (normalized to 0-1) for handwriting judgement. The original path data is kept for display.
- Files: `public/data/strokes-g*.json`, `tests/fixtures/strokes-1to10.json`

## 文部科学省・文化庁の資料（漢字の原簿）

`data/source/kanji-master.json`（学年・小学校で習う読み）は、次の公開資料の PDF の文字情報から `scripts/build-master.mjs` で作った。PDF は git に入れず、`.cache/mext/` に置いてビルドする（取得方法・SHA-256 は `data/source/SOURCES.md`）。取得日はすべて 2026-12-14。

- 文部科学省「音訓の小・中・高等学校段階別割り振り表」（平成29年3月）
  - https://www.mext.go.jp/a_menu/shotou/new-cs/1385768.htm
  - https://www.mext.go.jp/a_menu/shotou/new-cs/__icsFiles/afieldfile/2017/05/15/1385768.pdf
  - SHA-256: `0bc189982a50122f1e35dd6a751bfdff0ec5a0ad67e99eda916d012f859a5ae4`
  - 使った部分: 各漢字の配当学年（表中の数字）と、小学校に割り振られた音訓（付表は使わない。ただし媛・岐・滋・阪 の読みは付表2の都道府県名から、`SOURCES.md` 参照）
- 文部科学省「小学校学習指導要領（平成29年告示）」別表「学年別漢字配当表」
  - https://www.mext.go.jp/a_menu/shotou/new-cs/1384661.htm
  - https://www.mext.go.jp/content/20230120-mxt_kyoiku02-100002604_01.pdf
  - SHA-256: `6af90f134b243e44f9767c37ee3079fac092883fd6359b836a5733dd25b43902`
  - 別表は画像で文字情報が無いため、学年は割り振り表の数字を使い、学年ごとの字数（80/160/200/202/193/191）で確かめた
- 文化庁「常用漢字表」（平成22年内閣告示第2号）
  - https://www.bunka.go.jp/kokugo_nihongo/sisaku/joho/joho/kijun/naikaku/pdf/joyokanjihyo_20101130.pdf
  - SHA-256: `d9f28aeb4ce8250dbde07de20ac66cca71805ba09d94e4942c752dffa84d8d42`
  - 使った部分: 例（「上がる」など）から訓読みの送り仮名の位置を決めるためだけ
