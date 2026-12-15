/**
 * ワールドマップの 1エリア（1学年）の 道と点の ならべかた。
 * 座標は はば 360 の 単位（画面では はばに合わせて 拡大・縮小する）。y は 上が 0。
 * 道は 下のふちの まんなかから 入り、S字に くねりながら 上へのぼり、いちばん上の ボスを とおって 上のふちへ ぬける。
 */
export const MAP_W = 360
const CX = MAP_W / 2
/** 下のふちから 最初の点まで（エリアの名前の 帯が 入る） */
const BOTTOM = 118
/** 上のふちから ボスまで */
const TOP = 92
/** 道の 左右の ふれはば */
const AMP = 104
/** 点と点の 道のりの 間かく */
const SPACING = 76
/** さいごのステージから ボスまでの 道のり */
const BOSS_GAP = 100
/** 背景の絵（720x1080）の 縦横比より 短くしない */
export const MIN_H = 540
/** じゅんびちゅうの エリアの 高さ */
export const FOG_H = 300

export interface MapPoint {
  x: number
  y: number
}

export interface AreaLayout {
  height: number
  /** SVG の path の d */
  path: string
  /** ステージの点（順番どおり）。さいごが ボス */
  nodes: MapPoint[]
}

const SAMPLES = 240

/** u（0〜1）で 道の上の 位置。y は 最初の点からの 高さ（上が +） */
const curveAt = (u: number, halfWaves: number, v: number): MapPoint => ({
  x: CX + AMP * Math.sin(Math.PI * halfWaves * u),
  y: u * v,
})

/** 道のりの 表（i 番目の 標本までの 長さ） */
function arcTable(halfWaves: number, v: number): number[] {
  const table = [0]
  let prev = curveAt(0, halfWaves, v)
  for (let i = 1; i <= SAMPLES; i++) {
    const p = curveAt(i / SAMPLES, halfWaves, v)
    table.push(table[i - 1] + Math.hypot(p.x - prev.x, p.y - prev.y))
    prev = p
  }
  return table
}

/** 道のり s の ところの u */
function uAtArc(table: number[], s: number): number {
  if (s <= 0) return 0
  const total = table[SAMPLES]
  if (s >= total) return 1
  let lo = 0
  let hi = SAMPLES
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (table[mid] < s) lo = mid
    else hi = mid
  }
  const t = (s - table[lo]) / (table[hi] - table[lo] || 1)
  return (lo + t) / SAMPLES
}

const r1 = (n: number) => Math.round(n * 10) / 10

/** ステージの数から、エリアの高さ・道・点（ボスをふくむ）を 決める */
export function layoutArea(stageCount: number): AreaLayout {
  const n = Math.max(0, Math.floor(stageCount))
  const halfWaves = Math.max(1, Math.ceil(n / 4))
  const target = Math.max(0, n - 1) * SPACING + BOSS_GAP

  // 道のりが target になる 高さ v を さがす（v が大きいほど 道のりは のびる）
  let lo = 1
  let hi = target
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2
    if (arcTable(halfWaves, mid)[SAMPLES] < target) lo = mid
    else hi = mid
  }
  let v = hi
  let height = v + BOTTOM + TOP
  if (height < MIN_H) {
    height = MIN_H
    v = height - BOTTOM - TOP
  }
  const table = arcTable(halfWaves, v)
  const scale = table[SAMPLES] / target
  const base = height - BOTTOM
  const toScreen = (p: MapPoint): MapPoint => ({ x: r1(p.x), y: r1(base - p.y) })

  const nodes: MapPoint[] = []
  for (let i = 0; i < n; i++) nodes.push(toScreen(curveAt(uAtArc(table, i * SPACING * scale), halfWaves, v)))
  nodes.push(toScreen(curveAt(1, halfWaves, v)))

  const pts: string[] = [`M${CX} ${height}`]
  for (let i = 0; i <= SAMPLES; i += 4) {
    const p = toScreen(curveAt(i / SAMPLES, halfWaves, v))
    pts.push(`L${p.x} ${p.y}`)
  }
  pts.push(`L${CX} 0`)
  return { height: r1(height), path: pts.join(' '), nodes }
}
