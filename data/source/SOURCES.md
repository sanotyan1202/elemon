# kanji-master.json の原本

`data/source/kanji-master.json` は `npm run master`（`scripts/build-master.mjs`）で次の PDF から作る。PDF は git に入れない。下の URL から `.cache/mext/` に下の名前で保存する（ビルド時に SHA-256 を確かめる）。取得日はすべて 2026-12-14。

| 保存名（`.cache/mext/`） | 資料 | URL | SHA-256 |
|---|---|---|---|
| `mext-onkun-warifuri-h29.pdf` | 文部科学省「音訓の小・中・高等学校段階別割り振り表」（平成29年3月） | https://www.mext.go.jp/a_menu/shotou/new-cs/__icsFiles/afieldfile/2017/05/15/1385768.pdf | `0bc189982a50122f1e35dd6a751bfdff0ec5a0ad67e99eda916d012f859a5ae4` |
| `bunka-joyo-kanjihyo-2010.pdf` | 文化庁「常用漢字表」（平成22年内閣告示第2号） | https://www.bunka.go.jp/kokugo_nihongo/sisaku/joho/joho/kijun/naikaku/pdf/joyokanjihyo_20101130.pdf | `d9f28aeb4ce8250dbde07de20ac66cca71805ba09d94e4942c752dffa84d8d42` |
| `mext-shogakko-gakushu-shido-yoryo-h29.pdf` | 文部科学省「小学校学習指導要領（平成29年告示）」別表「学年別漢字配当表」 | https://www.mext.go.jp/content/20230120-mxt_kyoiku02-100002604_01.pdf | `6af90f134b243e44f9767c37ee3079fac092883fd6359b836a5733dd25b43902` |

- 割り振り表: 各漢字の配当学年（表中の数字）と、小学校に割り振られた音訓を使う。付表は使わない。
- 常用漢字表: 例（「上がる」など）から訓読みの送り仮名の位置を決めるためだけに使う。
- 学習指導要領の別表（学年別漢字配当表）は画像で文字情報が無いため、ビルドでは読まない。学年は割り振り表の数字を使い、学年ごとの字数（80/160/200/202/193/191）で確かめる。
- 例外: 媛・岐・滋・阪 は割り振り表に「小」の読みが無い（中学校の音訓だけ）。小学校では付表2の都道府県名（愛媛・岐阜・滋賀・大阪）で習うため、その字の部分の読み（ひめ・ぎ・し・さか）を `PREFECTURE_READINGS` で明示している。

取得例（git bash）:

```sh
mkdir -p .cache/mext
curl -sSL -o .cache/mext/mext-onkun-warifuri-h29.pdf https://www.mext.go.jp/a_menu/shotou/new-cs/__icsFiles/afieldfile/2017/05/15/1385768.pdf
curl -sSL -o .cache/mext/bunka-joyo-kanjihyo-2010.pdf https://www.bunka.go.jp/kokugo_nihongo/sisaku/joho/joho/kijun/naikaku/pdf/joyokanjihyo_20101130.pdf
curl -sSL -o .cache/mext/mext-shogakko-gakushu-shido-yoryo-h29.pdf https://www.mext.go.jp/content/20230120-mxt_kyoiku02-100002604_01.pdf
```
