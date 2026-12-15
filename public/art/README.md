# art の置きかえかた

`art-manifest.json` の `creatures` が、モンスターの種類の対応表です。

- 最初の3匹（`kind: "starter"`）は絵が5だんかい、敵（`enemy`）とボス（`boss`）は3だんかい
- いまは仮の絵（`placeholder/`）が入っています。1・2年の敵とボスの1だんかい目、最初の3匹は前からある絵です

## 自分の絵にする手順

1. 絵のファイルを `public/art/` の下に置く（SVG でも PNG でもよい。SVG は `viewBox` と `xmlns` を付け、script や外のURLは入れない。40KB 未満）
2. `art-manifest.json` の、その種類の `forms` のなかの該当する行の `file` を、置いたファイルの名前に書きかえる（`placeholder/…` → `monsters/…` など）
3. 名前を変えたいときは `name` を書きかえる（ひらがな・カタカナ）
4. `id` は変えない（きろくや対応づけに使うので、かえるとつながらなくなります）
5. `npm run build` で反映する

向きは、最初の3匹は右向き、敵とボスは左向きの絵にします。

## 仮の絵をもういちど作る

`npm run placeholders` は、対応表の各 `forms` のファイルがない場合だけ、`placeholder/<id>-<だんかい>.svg` を作って対応表をそれに向けます。ファイルがあるところは何もしないので、自分の絵に置きかえたあとに流しても安全です。
