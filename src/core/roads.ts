/**
 * 1学年の ステージの 道（分かれ道つき）。ステージの数だけで きまる（いつも おなじ形）。
 * 道は「1本道」と「2本に 分かれて また合わさる 分かれ道」の ならび。
 * ステージの番号は 道の順（分かれ道では 左の道を ぜんぶ、つぎに 右の道）。
 */
import type { GradeStages } from './stages'

export type RoadSegment =
  | { kind: 'run'; stages: number[] }
  | { kind: 'fork'; branches: [number[], number[]] }

export interface RoadGraph {
  /** ステージの id（順番どおり） */
  ids: string[]
  segments: RoadSegment[]
  /** ステージごとの 1つ前の ステージ（番号）。最初の ステージは [] */
  preds: number[][]
}

/** 最初の 1本道の 長さ */
const LEAD = 2
/** 分かれ道の 1本の 長さの 上限 */
const MAX_BRANCH = 3
/** これより 少ないと 分かれ道なし */
const MIN_FORK_COUNT = LEAD + 2 * 2 + 1

/** 段の 長さの 表: 1本道なら 正の数、分かれ道なら { b }（1本の 長さ） */
type Plan = (number | { b: number })[]

function plan(n: number): Plan {
  if (n <= 0) return []
  if (n < MIN_FORK_COUNT) return [n]
  // LEAD + (分かれ道 k こ、あいだに 合流の 1本道) + さいごの 1本道
  const body = n - LEAD - 1
  let k = Math.max(1, Math.round(body / 7))
  const branchLen = (k: number) => Math.floor((body - (k - 1)) / (2 * k))
  let b = branchLen(k)
  if (b > MAX_BRANCH && branchLen(k + 1) >= 2) {
    k += 1
    b = branchLen(k)
  }
  b = Math.min(b, MAX_BRANCH)
  // 1本道（合流 k-1 こ と さいご）。あまりは さいごから 前へ じゅんに くばる
  const runs = Array.from({ length: k }, () => 1)
  let left = body - (k - 1) - 2 * k * b
  for (let i = k - 1; left > 0; i = (i - 1 + k) % k, left--) runs[i] += 1
  const out: Plan = [LEAD]
  for (let i = 0; i < k; i++) out.push({ b }, runs[i])
  return out
}

export function buildRoadGraph(ids: string[]): RoadGraph {
  const segments: RoadSegment[] = []
  const preds: number[][] = []
  let next = 0
  let tails: number[] = []
  const take = (len: number) => Array.from({ length: len }, () => next++)
  for (const p of plan(ids.length)) {
    if (typeof p === 'number') {
      const stages = take(p)
      for (const s of stages) {
        preds[s] = tails
        tails = [s]
      }
      segments.push({ kind: 'run', stages })
    } else {
      const branches: [number[], number[]] = [take(p.b), take(p.b)]
      const ends: number[] = []
      for (const br of branches) {
        let prev = tails
        for (const s of br) {
          preds[s] = prev
          prev = [s]
        }
        ends.push(br[br.length - 1])
      }
      tails = ends
      segments.push({ kind: 'fork', branches })
    }
  }
  return { ids: [...ids], segments, preds }
}

/** 道の 形を みじかい文字で（例: "2 F3 1 F3 1"）。テスト・説明用 */
export function shapeOf(count: number): string {
  return buildRoadGraph(Array.from({ length: count }, (_, i) => String(i)))
    .segments.map((s) => (s.kind === 'run' ? String(s.stages.length) : `F${s.branches[0].length}`))
    .join(' ')
}

/** 最初の ステージからの 道の 段数（分かれ道の となりあう 点は おなじ段） */
export function roadDepths(g: RoadGraph): number[] {
  const d: number[] = []
  g.preds.forEach((ps, i) => {
    d[i] = ps.length === 0 ? 0 : Math.max(...ps.map((p) => d[p])) + 1
  })
  return d
}

const graphs = new WeakMap<GradeStages, RoadGraph>()

/** 学年の 道（おなじ 学年の データなら 作りなおさない） */
export function roadOf(g: GradeStages): RoadGraph {
  let r = graphs.get(g)
  if (!r) {
    r = buildRoadGraph(g.stages.map((s) => s.id))
    graphs.set(g, r)
  }
  return r
}

/** ステージが まだ いけないか（ボス・知らない id は false。ボスは べつの きまり） */
export function isStageLocked(all: GradeStages[], id: string, cleared: Set<string>): boolean {
  const g = all.find((x) => x.stages.some((s) => s.id === id))
  return g ? !isUnlocked(id, cleared, roadOf(g)) : false
}

/**
 * 相棒が 立つ ステージ: あそべて まだ クリアしていない ステージのうち、道の いちばん 先（同じなら 番号の 小さいほう）。
 * なければ null
 */
export function nextStageOf(g: GradeStages, cleared: Set<string>): string | null {
  const road = roadOf(g)
  const depth = roadDepths(road)
  let best = -1
  road.ids.forEach((id, i) => {
    if (cleared.has(id) || !isUnlocked(id, cleared, road)) return
    if (best < 0 || depth[i] > depth[best]) best = i
  })
  return best < 0 ? null : road.ids[best]
}

/**
 * あそべるか: 最初の ステージは いつも。クリアずみも いつも。
 * ほかは 1つ前の ステージの どれかが クリアずみなら（合流は どちらの 道からでも）。
 */
export function isUnlocked(stageId: string, cleared: Set<string>, graph: RoadGraph): boolean {
  const i = graph.ids.indexOf(stageId)
  if (i < 0) return false
  if (i === 0 || cleared.has(stageId)) return true
  return graph.preds[i].some((p) => cleared.has(graph.ids[p]))
}
