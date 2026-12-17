/**
 * 年齢の 確認（中立的な 年齢確認）。端末に のこすのは「13歳以上か／未満か」だけ（うまれた 年・月は のこさない）。
 * 13歳に なる 月は、その 日を すぎたか 分からないので 未満あつかい（安全がわ）
 */
export type AgeBand = '13plus' | 'under13'

const KEY = 'elemon-age-band'

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

export function getAgeBand(): AgeBand | null {
  try {
    const v = storage()?.getItem(KEY)
    return v === '13plus' || v === 'under13' ? v : null
  } catch {
    return null
  }
}

export function setAgeBand(band: AgeBand): void {
  try {
    storage()?.setItem(KEY, band)
  } catch {
    // のこせなくても つづける（つぎに ひらいた とき もう一度 きく）
  }
}

/** うまれた 年・月（1〜12）と いまの 日時から */
export function ageBandOf(year: number, month: number, now: Date = new Date()): AgeBand {
  const months = (now.getFullYear() - year) * 12 + (now.getMonth() + 1 - month)
  // 13歳 = 156か月。ちょうど 156 の 月は 誕生日が まだかも しれないので 未満
  return months > 13 * 12 ? '13plus' : 'under13'
}

/** えらべる 年（新しい 順。いまの 年から 100年まえまで） */
export function birthYears(now: Date = new Date()): number[] {
  const y = now.getFullYear()
  return Array.from({ length: 101 }, (_, i) => y - i)
}

// ---- 保護者の 同意（コードを 送る まえに チェック → ログインできたら サーバーに 記録する） ----

/** いまの プライバシーポリシーの 版（同意と いっしょに 記録する） */
export const POLICY_VERSION = '2026-12-17'

const CONSENT_KEY = 'elemon-pending-consent'

export interface PendingConsent {
  email: string
  policyVersion: string
}

/** 保護者が 同意して コードを 送った（ログインが すんだら 記録する） */
export function setPendingConsent(email: string): void {
  try {
    storage()?.setItem(CONSENT_KEY, JSON.stringify({ email: email.trim().toLowerCase(), policyVersion: POLICY_VERSION }))
  } catch {
    // のこせなくても ログインは できる
  }
}

/** 記録に 失敗した 同意を もどす */
export function setPendingConsentRaw(c: PendingConsent): void {
  try {
    storage()?.setItem(CONSENT_KEY, JSON.stringify(c))
  } catch {
    // なにもしない
  }
}

export function getPendingConsent(): PendingConsent | null {
  try {
    const raw = storage()?.getItem(CONSENT_KEY)
    const v = raw ? (JSON.parse(raw) as PendingConsent) : null
    return v && typeof v.email === 'string' && typeof v.policyVersion === 'string' ? v : null
  } catch {
    return null
  }
}

export function clearPendingConsent(): void {
  try {
    storage()?.removeItem(CONSENT_KEY)
  } catch {
    // なにもしない
  }
}
