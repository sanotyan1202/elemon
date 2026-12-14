import Dexie, { type EntityTable } from 'dexie'
import type { Grade, QuestionType } from '../core/types'
import type { Species } from '../core/monster'
import { applyAnswer, emptyStat, type QuestionStat } from '../core/weakness'

export interface TestRecord {
  id?: number
  at: number
  grade: Grade
  type: QuestionType
  score: number
  max: number
  items: { questionId: string; char: string; correct: boolean }[]
}

export interface MonsterProfile {
  species: Species
  maxLearned: number
  chosenAt: number
}

export interface SoundSettings {
  bgmOn: boolean
  seOn: boolean
  bgmVolume: number
  seVolume: number
}

export const DEFAULT_SOUND: SoundSettings = { bgmOn: true, seOn: true, bgmVolume: 0.5, seVolume: 0.8 }

const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)

export interface Store {
  available: boolean
  getMonster(): Promise<MonsterProfile | null>
  /** すでに選んでいたら上書きせず既存を返す */
  chooseMonster(species: Species, maxLearned: number, now: number): Promise<MonsterProfile>
  /** after = max(before, n)。モンスターがなければ何もしない */
  raiseMaxLearned(n: number): Promise<{ before: number; after: number }>
  getSound(): Promise<SoundSettings>
  saveSound(s: SoundSettings): Promise<void>
  /** 答え・テスト記録・モンスター・設定をすべて消す */
  resetAll(): Promise<void>
  getStats(ids: string[]): Promise<Map<string, QuestionStat>>
  recordAnswer(id: string, char: string, type: QuestionType, correct: boolean, now: number): Promise<QuestionStat>
  /** 全問題の統計（弱点一覧などの後続機能用） */
  allStats(): Promise<QuestionStat[]>
  saveTestRecord(r: TestRecord): Promise<void>
  listTestRecords(): Promise<TestRecord[]>
}

/** 永続化の差し替え口。Store のロジックは IndexedDB でもメモリでも共通。 */
interface Backend {
  getStat(id: string): Promise<QuestionStat | undefined>
  /** まとめて読む（Dexie は単一トランザクション） */
  getStats(ids: string[]): Promise<(QuestionStat | undefined)[]>
  /** 読み→更新→書きを不可分に行う */
  updateStat(id: string, fn: (cur: QuestionStat | undefined) => QuestionStat): Promise<QuestionStat>
  allStats(): Promise<QuestionStat[]>
  addTest(r: TestRecord): Promise<void>
  allTests(): Promise<TestRecord[]>
  /** profile 表の1行を読み→更新→書きで不可分に更新する */
  updateProfile<T>(key: ProfileKey, fn: (cur: T | undefined) => T | undefined): Promise<T | undefined>
  clearAll(): Promise<void>
}

type ProfileKey = 'monster' | 'sound'

function createStore(backend: Backend, available: boolean): Store {
  return {
    available,
    async getMonster() {
      return (await backend.updateProfile<MonsterProfile>('monster', (cur) => cur)) ?? null
    },
    async chooseMonster(species, maxLearned, now) {
      const m = await backend.updateProfile<MonsterProfile>('monster', (cur) => cur ?? { species, maxLearned, chosenAt: now })
      return m as MonsterProfile
    },
    async raiseMaxLearned(n) {
      let before = 0
      const m = await backend.updateProfile<MonsterProfile>('monster', (cur) => {
        if (!cur) return undefined
        before = cur.maxLearned
        return { ...cur, maxLearned: Math.max(cur.maxLearned, n) }
      })
      return { before, after: m?.maxLearned ?? 0 }
    },
    async getSound() {
      const s = await backend.updateProfile<SoundSettings>('sound', (cur) => cur)
      return { ...DEFAULT_SOUND, ...s }
    },
    async saveSound(s) {
      await backend.updateProfile<SoundSettings>('sound', () => ({
        ...s,
        bgmVolume: clamp01(s.bgmVolume),
        seVolume: clamp01(s.seVolume),
      }))
    },
    resetAll: () => backend.clearAll(),
    async getStats(ids) {
      const found = await backend.getStats(ids)
      const map = new Map<string, QuestionStat>()
      for (const s of found) if (s) map.set(s.id, s)
      return map
    },
    async recordAnswer(id, char, type, correct, now) {
      return backend.updateStat(id, (cur) => applyAnswer(cur ?? emptyStat(id, char, type), correct, now))
    },
    allStats: () => backend.allStats(),
    async saveTestRecord(r) {
      await backend.addTest(r)
    },
    async listTestRecords() {
      // 新しい順（同時刻なら後から保存したものが先）
      return (await backend.allTests()).sort((a, b) => b.at - a.at || (b.id ?? 0) - (a.id ?? 0))
    },
  }
}

function memoryBackend(): Backend {
  const stats = new Map<string, QuestionStat>()
  const tests: TestRecord[] = []
  const profile = new Map<ProfileKey, unknown>()
  let nextId = 1
  return {
    async updateProfile<T>(key: ProfileKey, fn: (cur: T | undefined) => T | undefined) {
      const next = fn(profile.get(key) as T | undefined)
      if (next !== undefined) profile.set(key, next)
      return next
    },
    async clearAll() {
      stats.clear()
      tests.length = 0
      profile.clear()
    },
    async getStat(id) {
      return stats.get(id)
    },
    async getStats(ids) {
      return ids.map((id) => stats.get(id))
    },
    async allStats() {
      return [...stats.values()]
    },
    async updateStat(id, fn) {
      const next = fn(stats.get(id))
      stats.set(id, next)
      return next
    },
    async addTest(r) {
      tests.push({ ...r, id: nextId++ })
    },
    async allTests() {
      return tests.slice()
    },
  }
}

type KanzyDb = Dexie & {
  stats: EntityTable<QuestionStat, 'id'>
  tests: EntityTable<TestRecord, 'id'>
  profile: EntityTable<{ key: ProfileKey }, 'key'>
}

/** テスト用: IndexedDB を使わないメモリだけのストア */
export function createMemoryStore(): Store {
  return createStore(memoryBackend(), false)
}

function dexieBackend(db: KanzyDb): Backend {
  return {
    updateProfile: <T>(key: ProfileKey, fn: (cur: T | undefined) => T | undefined) =>
      db.transaction('rw', db.profile, async () => {
        const row = (await db.profile.get(key)) as ({ key: ProfileKey } & T) | undefined
        const { key: _k, ...cur } = row ?? ({} as { key: ProfileKey })
        const next = fn(row ? (cur as unknown as T) : undefined)
        if (next !== undefined) await db.profile.put({ ...next, key } as { key: ProfileKey })
        return next
      }),
    clearAll: () =>
      db.transaction('rw', db.stats, db.tests, db.profile, async () => {
        await Promise.all([db.stats.clear(), db.tests.clear(), db.profile.clear()])
      }),
    getStat: (id) => db.stats.get(id),
    getStats: (ids) => db.stats.bulkGet(ids),
    allStats: () => db.stats.toArray(),
    updateStat: (id, fn) =>
      db.transaction('rw', db.stats, async () => {
        const next = fn(await db.stats.get(id))
        await db.stats.put(next)
        return next
      }),
    async addTest(r) {
      await db.tests.add(r)
    },
    allTests: () => db.tests.toArray(),
  }
}

const PROBE_ID = '__probe__'

const OPEN_TIMEOUT_MS = 3000

export async function openStore(name = 'kanzy', timeoutMs = OPEN_TIMEOUT_MS): Promise<Store> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const db = new Dexie(name) as KanzyDb
    db.version(1).stores({ stats: 'id, char', tests: '++id, at' })
    db.version(2).stores({ stats: 'id, char', tests: '++id, at', profile: 'key' })
    // open() が応答しない環境でアプリが固まらないよう時間切れでメモリに切り替える
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`IndexedDB open timed out after ${timeoutMs}ms`)), timeoutMs)
    })
    await Promise.race([db.open(), timeout])
    // 書き込めない環境（プライベートブラウズ等）を検出するための書き込み確認
    await db.stats.put(emptyStat(PROBE_ID, '', 'read'))
    await db.stats.delete(PROBE_ID)
    // 永続ストレージを要求（ブラウザによる自動削除を避ける）。待たず、結果も問わない
    try {
      void navigator.storage?.persist?.()?.catch(() => {})
    } catch {
      // 未対応環境では何もしない
    }
    return createStore(dexieBackend(db), true)
  } catch (e) {
    console.warn('IndexedDB is unavailable; using in-memory store', e)
    return createStore(memoryBackend(), false)
  } finally {
    clearTimeout(timer)
  }
}
