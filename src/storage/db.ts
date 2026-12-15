import Dexie, { type EntityTable } from 'dexie'
import type { Grade, QuestionType } from '../core/types'
import type { Species } from '../core/monster'
import { applyAnswer, emptyStat, type QuestionStat } from '../core/weakness'

export interface TestRecord {
  /** 端末の中だけの連番（並べ替え用） */
  id?: number
  /** 端末をまたいで一意の id（サーバーの test_records.id）。保存するときに無ければ作る */
  uid?: string
  at: number
  grade: Grade
  type: QuestionType
  score: number
  max: number
  items: { questionId: string; char: string; correct: boolean }[]
  stageId?: string
  kind?: 'stage' | 'boss' | 'grade'
}

export interface MonsterProfile {
  species: Species
  /** 計画4の「覚えた漢字の数」。もう使わない（古い行との互換のため残す） */
  maxLearned: number
  chosenAt: number
  /** 経験値。保存はモンスターの記録（creatures）側で、getMonster() が最初の相棒の分を入れて返す */
  exp: number
}

export interface StageProgress {
  id: string
  bestRead: number
  bestWrite: number
  bestPractice: number
  bossBest: number
  clearedAt: number | null
}

export interface StageOutcome {
  clearedNow: boolean
}

/** つかまえたモンスターごとの記録（id は図鑑の種類 id） */
export interface CreatureRecord {
  id: string
  exp: number
  count: number
  firstCaughtAt: number
}

export interface CatchOutcome {
  first: boolean
  count: number
  expBefore: number
  expAfter: number
}

const emptyProgress = (id: string): StageProgress => ({ id, bestRead: 0, bestWrite: 0, bestPractice: 0, bossBest: 0, clearedAt: null })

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
  chooseMonster(species: Species, now: number): Promise<MonsterProfile>
  allCreatures(): Promise<CreatureRecord[]>
  getCreature(id: string): Promise<CreatureRecord | null>
  /** 行がなければ何もしない（{0,0}） */
  addExp(id: string, amount: number): Promise<{ expBefore: number; expAfter: number }>
  /** 初回は count 1・exp 0 で作る。2回目以降は count+1 と bonusExp */
  catchCreature(id: string, bonusExp: number, now: number): Promise<CatchOutcome>
  getCompanion(): Promise<string | null>
  setCompanion(id: string): Promise<void>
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
  getStageProgress(ids: string[]): Promise<Map<string, StageProgress>>
  allStageProgress(): Promise<StageProgress[]>
  /** 初めてクリアした回だけ clearedNow true（読み・書き両方100）。経験値は足さない */
  recordStageTest(id: string, type: 'read' | 'write', score: number, now: number): Promise<StageOutcome>
  /** 全問正解の初回だけ clearedNow true。経験値は足さない */
  recordBoss(id: string, correct: number, total: number, now: number): Promise<StageOutcome>
  recordPractice(id: string, successes: number): Promise<void>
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
  allStages(): Promise<StageProgress[]>
  getStages(ids: string[]): Promise<(StageProgress | undefined)[]>
  /** stageProgress の1行を読み→更新→書きで不可分に更新する */
  updateStage<R>(id: string, fn: (cur: StageProgress | undefined) => { stage: StageProgress; result: R }): Promise<R>
  /**
   * 1つのトランザクションで、monster 行・最初のモンスターの記録・相棒をそろえる。
   * species があれば未選択のときだけ選ぶ。monster 行があるのに記録や相棒が欠けていれば補う（途中で壊れた古いデータの修復）。
   */
  ensureStarter(species: Species | undefined, now: number): Promise<MonsterProfile | undefined>
  allCreatures(): Promise<CreatureRecord[]>
  getCreature(id: string): Promise<CreatureRecord | undefined>
  /** creatures の1行を読み→更新→書きで不可分に更新する（row を返さなければ書かない） */
  updateCreature<R>(id: string, fn: (cur: CreatureRecord | undefined) => { row?: CreatureRecord; result: R }): Promise<R>
}

type ProfileKey = 'monster' | 'sound' | 'companion'

interface StarterAccess {
  getMonster(): Promise<MonsterProfile | undefined> | MonsterProfile | undefined
  putMonster(m: MonsterProfile): Promise<unknown> | unknown
  getCreature(id: string): Promise<CreatureRecord | undefined> | CreatureRecord | undefined
  putCreature(c: CreatureRecord): Promise<unknown> | unknown
  hasCompanion(): Promise<boolean> | boolean
  putCompanion(id: string): Promise<unknown> | unknown
}

/** ensureStarter の本体。backend ごとのトランザクションの中で呼ぶ */
async function ensureStarterRows(a: StarterAccess, species: Species | undefined, now: number): Promise<MonsterProfile | undefined> {
  let m = await a.getMonster()
  if (!m) {
    if (!species) return undefined
    m = { species, maxLearned: 0, chosenAt: now, exp: 0 }
    await a.putMonster(m)
  }
  if (!(await a.getCreature(m.species))) await a.putCreature({ id: m.species, exp: 0, count: 1, firstCaughtAt: m.chosenAt })
  if (!(await a.hasCompanion())) await a.putCompanion(m.species)
  return m
}

function createStore(backend: Backend, available: boolean): Store {
  const recordOutcome = (
    id: string,
    update: (p: StageProgress) => StageProgress,
    now: number,
    isCleared: (p: StageProgress) => boolean,
  ) =>
    backend.updateStage<StageOutcome>(id, (cur) => {
      const before = cur ?? emptyProgress(id)
      const next = update(before)
      const clearedNow = before.clearedAt === null && isCleared(next)
      return { stage: clearedNow ? { ...next, clearedAt: now } : next, result: { clearedNow } }
    })
  const getCompanion = async () => (await backend.updateProfile<{ id: string }>('companion', (cur) => cur))?.id ?? null
  return {
    available,
    async getMonster() {
      const m = await backend.ensureStarter(undefined, 0)
      if (!m) return null
      return { ...m, exp: (await backend.getCreature(m.species))?.exp ?? 0 }
    },
    async chooseMonster(species, now) {
      const m = (await backend.ensureStarter(species, now)) as MonsterProfile
      return { ...m, exp: (await backend.getCreature(m.species))?.exp ?? 0 }
    },
    allCreatures: () => backend.allCreatures(),
    async getCreature(id) {
      return (await backend.getCreature(id)) ?? null
    },
    addExp: (id, amount) =>
      backend.updateCreature(id, (cur) =>
        cur
          ? { row: { ...cur, exp: cur.exp + amount }, result: { expBefore: cur.exp, expAfter: cur.exp + amount } }
          : { result: { expBefore: 0, expAfter: 0 } },
      ),
    catchCreature: (id, bonusExp, now) =>
      backend.updateCreature<CatchOutcome>(id, (cur) => {
        if (!cur) return { row: { id, exp: 0, count: 1, firstCaughtAt: now }, result: { first: true, count: 1, expBefore: 0, expAfter: 0 } }
        const expAfter = cur.exp + bonusExp
        return { row: { ...cur, exp: expAfter, count: cur.count + 1 }, result: { first: false, count: cur.count + 1, expBefore: cur.exp, expAfter } }
      }),
    getCompanion,
    async setCompanion(id) {
      await backend.updateProfile<{ id: string }>('companion', () => ({ id }))
    },
    async getStageProgress(ids) {
      const map = new Map<string, StageProgress>()
      for (const s of await backend.getStages(ids)) if (s) map.set(s.id, s)
      return map
    },
    allStageProgress: () => backend.allStages(),
    recordStageTest: (id, type, score, now) =>
      recordOutcome(
        id,
        (p) => (type === 'read' ? { ...p, bestRead: Math.max(p.bestRead, score) } : { ...p, bestWrite: Math.max(p.bestWrite, score) }),
        now,
        (p) => p.bestRead >= 100 && p.bestWrite >= 100,
      ),
    recordBoss: (id, correct, total, now) =>
      recordOutcome(id, (p) => ({ ...p, bossBest: Math.max(p.bossBest, correct) }), now, () => total > 0 && correct === total),
    async recordPractice(id, successes) {
      await backend.updateStage<void>(id, (cur) => {
        const p = cur ?? emptyProgress(id)
        return { stage: { ...p, bestPractice: Math.max(p.bestPractice, successes) }, result: undefined }
      })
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
  const stages = new Map<string, StageProgress>()
  const creatures = new Map<string, CreatureRecord>()
  let nextId = 1
  return {
    async allStages() {
      return [...stages.values()]
    },
    async getStages(ids) {
      return ids.map((id) => stages.get(id))
    },
    async updateStage(id, fn) {
      const out = fn(stages.get(id))
      stages.set(id, out.stage)
      return out.result
    },
    ensureStarter: (species, now) =>
      ensureStarterRows(
        {
          getMonster: () => profile.get('monster') as MonsterProfile | undefined,
          putMonster: (m) => profile.set('monster', m),
          getCreature: (id) => creatures.get(id),
          putCreature: (c) => creatures.set(c.id, c),
          hasCompanion: () => profile.has('companion'),
          putCompanion: (id) => profile.set('companion', { id }),
        },
        species,
        now,
      ),
    async allCreatures() {
      return [...creatures.values()]
    },
    async getCreature(id) {
      return creatures.get(id)
    },
    async updateCreature(id, fn) {
      const out = fn(creatures.get(id))
      if (out.row) creatures.set(id, out.row)
      return out.result
    },
    async updateProfile<T>(key: ProfileKey, fn: (cur: T | undefined) => T | undefined) {
      const next = fn(profile.get(key) as T | undefined)
      if (next !== undefined) profile.set(key, next)
      return next
    },
    async clearAll() {
      stats.clear()
      tests.length = 0
      profile.clear()
      stages.clear()
      creatures.clear()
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
  stageProgress: EntityTable<StageProgress, 'id'>
  creatures: EntityTable<CreatureRecord, 'id'>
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
      db.transaction('rw', db.stats, db.tests, db.profile, db.stageProgress, db.creatures, async () => {
        await Promise.all([db.stats.clear(), db.tests.clear(), db.profile.clear(), db.stageProgress.clear(), db.creatures.clear()])
      }),
    ensureStarter: (species, now) =>
      db.transaction('rw', db.profile, db.creatures, () =>
        ensureStarterRows(
          {
            getMonster: async () => {
              const row = (await db.profile.get('monster')) as ({ key: ProfileKey } & MonsterProfile) | undefined
              if (!row) return undefined
              const { key: _k, ...rest } = row
              return rest as MonsterProfile
            },
            putMonster: (m) => db.profile.put({ ...m, key: 'monster' } as { key: ProfileKey }),
            getCreature: (id) => db.creatures.get(id),
            putCreature: (c) => db.creatures.put(c),
            hasCompanion: async () => !!(await db.profile.get('companion')),
            putCompanion: (id) => db.profile.put({ key: 'companion', id } as { key: ProfileKey }),
          },
          species,
          now,
        ),
      ),
    allCreatures: () => db.creatures.toArray(),
    getCreature: (id) => db.creatures.get(id),
    updateCreature: (id, fn) =>
      db.transaction('rw', db.creatures, async () => {
        const out = fn(await db.creatures.get(id))
        if (out.row) await db.creatures.put(out.row)
        return out.result
      }),
    allStages: () => db.stageProgress.toArray(),
    getStages: (ids) => db.stageProgress.bulkGet(ids),
    updateStage: (id, fn) =>
      db.transaction('rw', db.stageProgress, async () => {
        const out = fn(await db.stageProgress.get(id))
        await db.stageProgress.put(out.stage)
        return out.result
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

// DB 名は旧名 'kanzy' のまま（アプリ名をエレモンに変えても、今までの記録を残すため）
export async function openStore(name = 'kanzy',timeoutMs = OPEN_TIMEOUT_MS): Promise<Store> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const db = new Dexie(name) as KanzyDb
    db.version(1).stores({ stats: 'id, char', tests: '++id, at' })
    db.version(2).stores({ stats: 'id, char', tests: '++id, at', profile: 'key' })
    db.version(3).stores({ stats: 'id, char', tests: '++id, at', profile: 'key', stageProgress: 'id' })
    db.version(4)
      .stores({ stats: 'id, char', tests: '++id, at', profile: 'key', stageProgress: 'id', creatures: 'id' })
      .upgrade(async (tx) => {
        // 選んでいたモンスターを、モンスターごとの記録に移して相棒にする
        const m = (await tx.table('profile').get('monster')) as (Partial<MonsterProfile> & { species: Species }) | undefined
        if (!m) return
        await tx.table('creatures').put({ id: m.species, exp: m.exp ?? 0, count: 1, firstCaughtAt: m.chosenAt ?? 0 })
        await tx.table('profile').put({ key: 'companion', id: m.species })
      })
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
