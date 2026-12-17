import { pairsOfEnemy, stagesOfPair, type ArtManifest, type Creature } from './art'
import type { GradeStages } from './stages'
import type { Grade } from './types'

/** ずかんの「であえる ばしょ」の みだし */
export const HABITAT_TITLE = 'であえる {場所|ばしょ}'

/** さいしょの 3匹 */
export const STARTER_HABITAT = '{最初|さいしょ}に {選|えら}べる {仲間|なかま}'

/** ずかんの 中での ワールドの よびかた（みじかい。「ワールド2」） */
const world = (g: Grade | string) => `ワールド${g}`

/**
 * その子に であえる ばしょ（記録では なく、きまりから 出す）。文は 印つき（core/kanjiText）。
 * - ふつうの敵: その子が 出る ステージの くみ（「ワールド2 ステージ 5・6」。いくつか あれば「、」で つなぐ）
 * - ボス: 「ワールド2の ボス」、いろちがい: 「ワールド2の ボス（まれに）」
 * - レアモンスター: 「ワールド1の ステージ（まれに）」（ワールドごとに 1しゅるい）
 * - さいしょの 3匹: 「さいしょに えらべる なかま」
 * わからない（ステージの データが ない など）ときは null
 */
export function habitatOf(m: ArtManifest, stages: readonly GradeStages[], c: Creature): string | null {
  if (c.kind === 'starter') return STARTER_HABITAT
  if (c.rare && c.rareGrades) {
    const gs = [...c.rareGrades].sort((a, b) => a - b)
    return `${world(gs.join('・'))}の ステージ（まれに）`
  }
  if (!c.grade) return null
  if (c.kind === 'boss') return c.variantOf ? `${world(c.grade)}の ボス（まれに）` : `${world(c.grade)}の ボス`
  const g = stages.find((x) => x.grade === c.grade)
  if (!g || g.stages.length === 0) return null
  const pairs = pairsOfEnemy(m, c, g.stages.length)
  if (pairs.length === 0) return null
  const parts = pairs.map((p) => stagesOfPair(p, g.stages.length).map((s) => s + 1).join('・'))
  return `${world(c.grade)} ステージ ${parts.join('、')}`
}
