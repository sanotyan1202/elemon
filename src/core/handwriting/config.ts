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

// --- 似た字（午/牛・刀/力・右/石・見/貝 など）を分けるための画ごとの検査（Task 11） ---
// 平均距離だけでは「平行な 2 画のどちらが長いか」「縦画が横画を突き抜けるか」が見えないため足した。
// どれも書き順・画の向きは問わない。値は 1・2年の acceptance と confusables で調整
// （記録: .superpowers/sdd/2026-12-14-kanzy-3-full-data/task-11-report.md）。
//
// 対応した画どうしの、始点・終点のずれの上限（向きは近い方の組み合わせ）。
// 0.20 だと REALISTIC で 大/太/園 が 80% 台に落ちる。0.25 はほぼ無料で 古/右・入/八 に効く。
export const ENDPOINT_THRESHOLD = 0.25
// 対応した画どうしの長さの比（短い方/長い方）の下限。見/貝 の最後の画（乚 と ヽ）を分ける。
// 短い画（点など）は比がぶれやすく、全画にかけると 雲 などが 0% になるので、
// 長い方が LENGTH_RATIO_MIN_LEN 以上の組にだけかける。
export const LENGTH_RATIO_MIN = 0.6
export const LENGTH_RATIO_MIN_LEN = 0.4
// 突き抜け（geometry.endpointOverhang）: 画の端が別の画を越えて出ている長さ（+）/届かない長さ（-）。
// 片方が「ほぼ接している」（-OVERHANG_GAP < 値 < OVERHANG_TOUCH）のに、
// もう片方が OVERHANG_MIN より長く突き抜けていたら、その画は bad。
// 牛 の縦画は上の横画を約 0.25 突き抜け、午 は接するだけ。刀/力・右/石 も同じ形の違い。
export const OVERHANG_TOUCH = 0.04
export const OVERHANG_GAP = 0.12
export const OVERHANG_MIN = 0.18
// 端から別の画までがこれより遠いときは突き抜けを測らない
export const OVERHANG_RANGE = 0.35
