/**
 * ゲスト（ログインしないで あそんで いる 子）への「おうちの ひとに『データの ほぞん』を たのんでね」の きまり。
 * - ゲストの ときだけ
 * - 区切り: はじめて ボスを たおした とき（1回だけ）、または 前に 出して（とじて）から 7日 たった とき
 * - とじたら つぎの 区切りまで 出さない。あそびを 止めない（ホームの 小さな おしらせ）
 */

export const REMINDER_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000

export interface ReminderMemory {
  /** さいごに とじた 日時 */
  dismissedAt?: number
  /** ボスの 区切りを とじた ときの モンスターを えらんだ 日時（あたらしく はじめたら また 出す） */
  bossAckFor?: number
}

export interface ReminderInput {
  guest: boolean
  /** いまの 記録を はじめた 日時（最初の モンスターを えらんだ 日時） */
  startedAt: number
  /** ボスを 1回でも たおした */
  bossCleared: boolean
  now: number
  memory: ReminderMemory
}

export function shouldShowReminder({ guest, startedAt, bossCleared, now, memory }: ReminderInput): boolean {
  if (!guest) return false
  if (bossCleared && memory.bossAckFor !== startedAt) return true
  // 前の 記録で とじた 日時より、いまの 記録を はじめた 日時が あとなら そこから 数える
  const since = Math.max(memory.dismissedAt ?? 0, startedAt)
  return now - since >= REMINDER_INTERVAL_MS
}

export function dismissReminder(memory: ReminderMemory, input: { startedAt: number; bossCleared: boolean; now: number }): ReminderMemory {
  return {
    dismissedAt: input.now,
    bossAckFor: input.bossCleared ? input.startedAt : memory.bossAckFor,
  }
}

const KEY = 'elemon-save-reminder'

export function loadReminderMemory(): ReminderMemory {
  try {
    const raw = globalThis.localStorage?.getItem(KEY)
    const m = raw ? (JSON.parse(raw) as ReminderMemory) : {}
    return {
      dismissedAt: typeof m.dismissedAt === 'number' ? m.dismissedAt : undefined,
      bossAckFor: typeof m.bossAckFor === 'number' ? m.bossAckFor : undefined,
    }
  } catch {
    return {}
  }
}

export function saveReminderMemory(m: ReminderMemory): void {
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(m))
  } catch {
    // おぼえられなくても あそびは つづく
  }
}
