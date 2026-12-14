export const RESAMPLE_POINTS = 16
// しきい値は字の大きさ=1 に対する距離。Task 4 の acceptance（distort MILD）で調整:
//   0.16/0.10 → 正しい字 98.7%（最小 二 93%）、別の字 ✕ 100%
//   0.18/0.12 → 正しい字 99.4%（最小 二 93%）、別の字 ✕ 100%（大きめの試行でも 99.96%）
//   0.20/0.14 → 正しい字 99.8%、別の字 ✕ 98.7%（火/水/木 を取り違え始める）
// 子ども向けにゆるめを優先し、別の字の取り違えが出始める手前の値にした。
export const STROKE_THRESHOLD = 0.18 // 1画の平均距離の上限
export const MEAN_THRESHOLD = 0.12 // 全画の平均距離の上限
// 書いた字の外接矩形の長辺がこれ未満なら「ちいさすぎ」（パッド座標: 枠の大きさ=1）
export const MIN_DRAWN_SIZE = 0.1

// 判定のための大きさ・位置そろえ（Task 11 fix）。外接矩形ではなく、線の重心と広がりでそろえる:
// 字の大きさ = NORMALIZE_SPREAD × （線の長さで重みをつけた、重心からの二乗平均距離）。
// 外接矩形だと、1 本の画の端が少しのびただけで字全体が縮み、全部の画がずれて見える
// （CHILD で 園/図/丸 が 64〜80%）。重心と広がりは端ののびに鈍い。2.6 のとき、1・2年の手本の外接矩形の長辺は
// 平均 1.08（0.85〜1.34）で、外接矩形でそろえていたころとほぼ同じ大きさ（しきい値をそのまま使える）。
export const NORMALIZE_SPREAD = 2.6

// --- 似た字（午/牛・刀/力・右/石・見/貝 など）を分けるための画ごとの検査（Task 11） ---
// 平均距離だけでは「平行な 2 画のどちらが長いか」「縦画が横画を突き抜けるか」が見えないため足した。
// どれも書き順・画の向きは問わない。値は 1・2年の acceptance（MILD・REALISTIC・CHILD）と confusables で調整
// （記録: .superpowers/sdd/2026-12-14-kanzy-3-full-data/task-11-report.md）。
//
// 対応した画どうしの、始点・終点のずれの上限（向きは近い方の組み合わせ）。
// 子どもは端の長さがそろわない（CHILD）ので大きめ。0.35 で 古/右・牛/午 の取りこぼしを拾う。
export const ENDPOINT_THRESHOLD = 0.35
// 対応した画どうしの長さの比（短い方/長い方）の下限。見/貝 の最後の画（乚 と ヽ）を分ける。
// 0.6 だと CHILD で 夕/風 が下がる（夕 93.6→97.7%）。0.5 でも 見/貝 は 100%。
// 短い画（点など）は比がぶれやすく、全画にかけると 雲 などが 0% になるので、
// 長い方が LENGTH_RATIO_MIN_LEN 以上の組にだけかける。
export const LENGTH_RATIO_MIN = 0.5
export const LENGTH_RATIO_MIN_LEN = 0.4
// 突き抜け（geometry.endpointOverhang）: 画の端が別の画を越えて出ている長さ（+）/届かない長さ（-）。
// 「接している」= -OVERHANG_GAP < 値 < OVERHANG_TOUCH。次のどちらかならその画は bad:
//   (1) 手本が接している のに、書いた画が OVERHANG_MIN より長く突き抜けている（牛 を 午 の手本で）
//   (2) 手本が OVERHANG_TEMPLATE_MIN + OVERHANG_TEMPLATE_PER_LEN × 手本の画の長さ 以上
//       突き抜けている のに、書いた画が接している（午 を 牛 の手本で）
// (2) の長さに比例する余裕は、子どもが画の端を少し短く書いても（CHILD: 長さの ±15%）
// 手本の突き抜けが残る画だけを見るため。毛/手 の 乚 の上端（約 0.20、長い画）はこれで外れ、
// 牛/力/古/右 の突き抜け（長さに対して大きい）は残る。
// 「接している」の幅。0.04/0.12 より狭めると CHILD で 魚/年 が上がり（94→96%、97→98%）、
// 似た字は 刀→力 99→88%、石→右 97→93% と少し下がる（どれも 75% 以上）。
export const OVERHANG_TOUCH = 0.03
export const OVERHANG_GAP = 0.08
// 0.25 にすると 力 を 刀 の手本で書いたときの ✕ が 84→61% に落ちる（記録参照）。
export const OVERHANG_MIN = 0.21
export const OVERHANG_TEMPLATE_MIN = 0.12
export const OVERHANG_TEMPLATE_PER_LEN = 0.1
// 端から別の画までがこれより遠いときは突き抜けを測らない
export const OVERHANG_RANGE = 0.35
