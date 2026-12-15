# art の絵の置きかえかた

`art-manifest.json` の `creatures` に、モンスターが ぜんぶ ならんでいます。いまは仮の絵（`placeholder/`）です。

## どのモンスターか さがす

`name`（なまえ）か `id` で さがします。

- `seiryu` = 青竜、`byakko` = 白虎、`suzaku` = 朱雀（さいしょの3ひき。絵は3だんかい = 2かい しんか）
- `g3-05` = 3年の5ばんめの てき、`g3-boss` = 3年のボス（てきとボスは 1・2・3だんかいの どれか。`forms` の かずが そのまま だんかいの かず。ふやす・へらすときは 1〜3こに する）
- しんかは Lv.10 で 2だんかいめ、Lv.25 で 3だんかいめ。だんかいが すくない子は そこで とまります

## 手じゅん

1. 絵のファイルを `public/art/` のなかに おく（SVG は 40KB みまん。PNG・WebP は 128KB みまん）
2. そのモンスターの `forms` に ならぶ「パスの もじ」を、おいたファイルの パスに かきかえる
   - まえ: `"placeholder/g3-01-1.svg"`
   - あと: `"enemies/g3-01-1.png"`
3. `id` は かえない
4. `npm run build` で はんえいする

おなじ なまえの ファイルを うわがきして さしかえても だいじょうぶです。ビルドの とき 絵の 中身から みじかい ハッシュを つくって、くばる `art-manifest.json` に 入れ（`versions`）、アプリは 絵の URL に `?v=<ハッシュ>` を つけて よみます。中身が かわれば URL も かわるので、スマホに のこった ふるい 絵（キャッシュ）は つかわれません。さしかえたあとは `npm run build`（くばるなら `npm run deploy`）だけで よく、ほかの 手じゅんは いりません（`npm run dev` でも そのまま はんえい）。`public/art/art-manifest.json` に `versions` を かく ひつようは ありません。

じぶんの絵は `placeholder/` の そとに おいてください（たとえば `art/custom/` や `art/generated/`）。`forms` は そこを さすようにします。`placeholder/` のなかの ファイルは 仮の絵としてあつかわれるので、むきを ひっくりかえしません。

絵の むきは、さいしょの3ひきは みぎむき、てきとボスは ひだりむき。

## AIで まとめて つくる

OpenAI の Image API で、ぜんぶの モンスターの絵を つくれます（お金が かかります）。絵の タッチは 青竜（せいりゅう）の 3まいの絵に そろえます。

1. 青竜の絵 3まいを `art-source/seiryu/` に おく。なまえは `seiryu-1.png` 〜 `seiryu-3.png`（1 が いちばん 小さい、3 が いちばん つよい。`.jpg` `.webp` でもOK）。青竜じたいは この3まいを そのまま つかいます（`public/art/generated/seiryu-1〜3.webp` に へんかん ずみ。できているファイルは つくりません）。白虎・朱雀の 3だんかいは SVG の 仮の絵で、AI で つくると おきかわります
2. それぞれの モンスターの 見た目の せつめいは `art-source/descriptions.json`（えいご）。かえたければ ここを かきかえる
3. APIキーを 入れる（PowerShell）: `$env:OPENAI_API_KEY = "sk-..."`
4. まず ためす: `npm run generate-art -- --only g1-01 --dry-run`（なにを つくるか 見るだけ。お金は かからない）
5. `--dry-run` を とって うごかす: `npm run generate-art -- --only g1-01`
6. `public/art/generated/` に できた絵を 見て たしかめる
7. よければ ぜんぶ つくる: `npm run generate-art`

- できた絵は `public/art/generated/<id>-<だんかい>.webp` に おかれ、`art-manifest.json` の `forms` も 自動で かきかわります
- てきとボスは、`forms` の かずだけ（1〜3まい）つくります。「stage k of N」の N も その子の かずです
- もう ある絵は つくりません。気に入らない絵は その ファイルを けしてから もういちど うごかすと、つくりなおします
- とちゅうで 止めても、つぎに うごかせば つづきから つくります
- べんりな オプション: `--forms 1`（だんかい1だけ）、`--limit 5`（5まいまで）、`--quality low`（安く ためす）

## 背景（マップ・戦闘・タイトル）

- 学年ごとの エリアの 名前と 背景は `art-manifest.json` の `areas`（`name`・`mapBg`・`battleBg`）、タイトル画面は `titleBg`
- AI で つくる: `npm run generate-backgrounds -- --dry-run` で たしかめてから `npm run generate-backgrounds`（13まい）。`--only map-1,3,title` で 一部だけ（`3` は map-3 と battle-3）
- 情景の せつめいは `art-source/backgrounds.json`（えいご）。できた絵は `public/art/bg/`。けしてから うごかすと つくりなおします

## なまえを かえたいとき

`name` を かきかえます。ただし、仮の絵（SVG）のなかに かいてある なまえは 自動では かわりません。その仮の絵のファイルを けしてから `npm run placeholders` を うごかすと、あたらしい なまえで つくりなおされます。

`npm run placeholders` は、ファイルが ないところだけ つくるので、じぶんの絵を おいたあとに うごかしても あんぜんです。
