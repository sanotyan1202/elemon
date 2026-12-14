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
  recordAnswer(id: string, char: string, correct: boolean, now: number): Promise<QuestionStat>
  saveTestRecord(r: TestRecord): Promise<void>
  listTestRecords(): Promise<TestRecord[]>
}

/** 永続化の差し替え口。Store のロジックは IndexedDB でもメモリでも共通。 */
interface Backend {
  getStat(id: string): Promise<QuestionStat | undefined>
  putStat(stat: QuestionStat): Promise<void>
  addTest(r: TestRecord): Promise<void>
  allTests(): Promise<TestRecord[]>
}

function createStore(backend: Backend, available: boolean): Store {
  return {
    available,
    async getStats(ids) {
      const found = await Promise.all(ids.map((id) => backend.getStat(id)))
      const map = new Map<string, QuestionStat>()
      for (const s of found) if (s) map.set(s.id, s)
      return map
    },
    async recordAnswer(id, char, correct, now) {
      const current = (await backend.getStat(id)) ?? emptyStat(id, char)
      const next = applyAnswer(current, correct, now)
      await backend.putStat(next)
      return next
    },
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
    async putStat(stat) {
      stats.set(stat.id, stat)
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
    async putStat(stat) {
      await db.stats.put(stat)
    },
    async addTest(r) {
      await db.tests.add(r)
    },
    allTests: () => db.tests.toArray(),
  }
}

export async function openStore(name = 'kanzy'): Promise<Store> {
  try {
    const db = new Dexie(name) as KanzyDb
    db.version(1).stores({ stats: 'id', tests: '++id, at' })
    await db.open()
    return createStore(dexieBackend(db), true)
  } catch {
    return createStore(memoryBackend(), false)
  }
}