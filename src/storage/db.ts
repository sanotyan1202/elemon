import Dexie, { type EntityTable } from 'dexie'
import type { Grade, QuestionType } from '../core/types'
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

export interface Store {
  available: boolean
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
}

function createStore(backend: Backend, available: boolean): Store {
  return {
    available,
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
  let nextId = 1
  return {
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
}

function dexieBackend(db: KanzyDb): Backend {
  return {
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
