import type { RoadGraph } from '../core/roads'

/**
 * ワールドマップの 1エリア（1学年）の 道と点の ならべかた。
 * 座標は はば 360 の 単位（画面では はばに合わせて 拡大・縮小する）。y は 上が 0。
 * 道は 下のふちの まんなかから 入り、くねりながら 上へのぼる。分かれ道では 左右 2本に 分かれて また 合わさり、
 * いちばん上の ボスを とおって 上のふちへ ぬける。
 */
export const MAP_W = 360
const CX = MAP_W / 2
/** 下のふちから 最初の点まで（エリアの名前の 帯が 入る） */
const BOTTOM = 118
/** 上のふちから ボスまで */
const TOP = 92
/** 1本道の 左右の ふれはば */
const AMP = 96
/** 分かれ道の 左右の 道の まんなかからの はなれぐあい */
const LANE = 82
/** 段と段の 高さ */
const ROW = 80
/** さいごのステージから ボスまでの 高さ */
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
  /** SVG の path の d（道ぜんぶ。分かれ道は べつの 線） */
  path: string
  /** ステージの点（番号どおり）。さいごが ボス */
  nodes: MapPoint[]
}

const r1 = (n: number) => Math.round(n * 10) / 10

/** 段: 1本道なら 点 1つ、分かれ道なら 左右 2つ */
type Row = [number] | [number, number]

function rowsOf(g: RoadGraph): Row[] {
  const rows: Row[] = []
  for (const s of g.segments) {
    if (s.kind === 'run') for (const i of s.stages) rows.push([i])
    else s.branches[0].forEach((l, j) => rows.push([l, s.branches[1][j]]))
  }
  return rows
}

/** 下の点 a から 上の点 b へ、上下に むいた なめらかな 曲線 */
const curve = (a: MapPoint, b: MapPoint) => {
  const my = r1((a.y + b.y) / 2)
  return `M${a.x} ${a.y} C${a.x} ${my} ${b.x} ${my} ${b.x} ${b.y}`
}

/** 道の 形から、エリアの高さ・道・点（ボスをふくむ）を 決める */
export function layoutArea(g: RoadGraph): AreaLayout {
  const rows = rowsOf(g)
  const n = g.ids.length
  const natural = Math.max(0, rows.length - 1) * ROW + BOSS_GAP
  const height = Math.max(MIN_H, natural + BOTTOM + TOP)
  const scale = (height - BOTTOM - TOP) / natural
  const base = height - BOTTOM

  const nodes: MapPoint[] = new Array(n + 1)
  // 1本道の 点は ゆるい S字。分かれ道の となりは まんなか（そこから 左右に 分かれる）
  let wave = 0
  rows.forEach((row, k) => {
    const y = r1(base - k * ROW * scale)
    if (row.length === 2) {
      nodes[row[0]] = { x: CX - LANE, y }
      nodes[row[1]] = { x: CX + LANE, y }
      return
    }
    const nearFork = rows[k - 1]?.length === 2 || rows[k + 1]?.length === 2
    const x = nearFork ? CX : r1(CX + AMP * Math.sin((Math.PI / 2) * (wave + 0.5)))
    wave += 1
    nodes[row[0]] = { x, y }
  })
  const boss: MapPoint = { x: CX, y: r1(base - natural * scale) }
  nodes[n] = boss

  const parts: string[] = []
  if (n === 0) parts.push(curve({ x: CX, y: height }, boss))
  else parts.push(curve({ x: CX, y: height }, nodes[0]))
  g.preds.forEach((ps, i) => ps.forEach((p) => parts.push(curve(nodes[p], nodes[i]))))
  if (n > 0) parts.push(curve(nodes[n - 1], boss))
  parts.push(`M${CX} ${boss.y} L${CX} 0`)
  return { height: r1(height), path: parts.join(' '), nodes }
}
