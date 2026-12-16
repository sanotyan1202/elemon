import Dexie, { type EntityTable, type Table } from 'dexie'
import type { Grade, QuestionType } from '../core/types'
import type { Species } from '../core/monster'
import { applyAnswer, emptyStat, type QuestionStat } from '../core/weakness'
import { requestPersist } from './persist'
import {
  creatureFromRow,
  creatureToRow,
  isMetRowId,
  keyOf,
  mergeRow,
  metFromRow,
  metToRow,
  normalizeRow,
  profileFromRow,
  profileToRow,
  rowsEqual,
  stageFromRow,
  stageToRow,
  statFromRow,
  statToRow,
  testFromRow,
  testToRow,
  type AnyRow,
  type LocalProfile,
  type RowOf,
  type TableName,
} from '../sync/rows'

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

/**
 * ステージの よみ・かきバトルの 記録（bestRead / bestWrite）。バトル v4 から「敵を たおした」は 100 で 残す
 * （たおせなかったら 0。max なので 下がらない）。前の 100点満点の 記録の 100 も「たおした」と 同じに あつかう。
 * これで 表の形（Dexie・サーバー）は かえずに すむ。
 */
export const DEFEATED_SCORE = 100

export interface StageProgress {
  id: string
  /** 100 = よみバトルで 敵を たおした（前の 100点を ふくむ）。それより 小さいのは 前の 点数 */
  bestRead: number
  /** 100 = かきバトルで 敵を たおした（前の 100点を ふくむ） */
  bestWrite: number
  /** じゅんび（なぞり練習）の さいこう。じゅんびは なくなったので もう つかわない（表の形を かえないため のこす） */
  bestPractice: number
  bossBest: number
  clearedAt: number | null
}

/** その種類の バトルで 敵を たおしたことが あるか */
export const stageDefeated = (p: StageProgress | undefined, type: 'read' | 'write'): boolean =>
  ((type === 'read' ? p?.bestRead : p?.bestWrite) ?? 0) >= DEFEATED_SCORE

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

/**
 * バトルで 敵として であった子（id は図鑑の種類 id、at は はじめて であった 日時）。
 * ずかんで「であった けど まだ なかまで ない」子を グレーで 見せる。なかまに した子は 記録が なくても であった あつかい
 */
export interface MetRecord {
  id: string
  at: number
}

export interface CatchOutcome {
  first: boolean
  count: number
  expBefore: number
  expAfter: number
}

/** サーバーへ送る待ちの1行（同じ表・キーは最新の1つだけ） */
export interface OutboxEntry {
  seq: number
  table: TableName
  key: string
  row: AnyRow
  /** 積んだ日時（ms） */
  at: number
}

/** サーバーが受けつけなかった（なおしても送れない）行。後ろの行が止まらないよう、送る待ちから外して置いておく */
export interface DeadLetter {
  id?: number
  table: TableName
  key: string
  row: AnyRow
  at: number
  /** 失敗の理由（サーバーのエラー） */
  error: string
}

/** この端末の記録の持ち主（ログインした人。ログインしないで あそぶ ときは GUEST_OWNER） */
export interface LocalOwner {
  id: string
  email: string | null
}

/**
 * ログインしないで あそぶ ときの 持ち主（この 端末の ゲスト）。Supabase の ユーザー id（uuid）とは 重ならない。
 * ゲストの 記録は サーバーに 送らない。保護者が ログインした ときに、その アカウントに むすびつける
 */
export const GUEST_OWNER: LocalOwner = { id: 'guest:device', email: null }

export const isGuestOwner = (o: LocalOwner | null | undefined): boolean => o?.id === GUEST_OWNER.id

/** ゲストとして はじめられるか（claimForGuest の けっか） */
export type GuestClaim =
  /** 持ち主は ゲスト（いま ゲストに した ものも ふくむ） */
  | { kind: 'guest' }
  /** ログインして いた 人の 記録が ある（ログインが 切れた）。まぜない・かってに けさない */
  | { kind: 'owned'; owner: LocalOwner; pending: number }

/**
 * あずかりの 記録: 一度 ログインに 使われた 端末に、持ち主の ない まだ 送れて いない 行が あった
 * （ログアウトの あとに 古いタブが 書いた 残り）。ゲストの 記録と まぜないよう 送る待ちの 行だけ ここに よけて、
 * 子どもは ゲストで あそびつづける。保護者が その人で ログインすれば 送る・確かめて 捨てる
 */
export interface OrphanRecords {
  /** たぶんの 持ち主（さいごに ログアウトした 人）。分からなければ null */
  owner: LocalOwner | null
  rows: { table: TableName; key: string; row: AnyRow; at: number }[]
  /** よけた 日時 */
  at: number
}

/** 書きこみの まえの 確かめ（タブを またいで 持ち主が かわって いたら 書かない） */
export type WriteGuard = (owner: LocalOwner | null) => boolean

/** 書きこみの 確かめに とおらなかった（ほかの タブで ログイン・ログアウト した など） */
export class WriteBlockedError extends Error {
  constructor() {
    super('the local records now belong to someone else; not writing')
    this.name = 'WriteBlockedError'
  }
}

export interface WipeOptions {
  /** 送る待ち（と送れない行）が残っていれば消さない。確かめと消すのは1つの tx の中 */
  onlyIfOutboxEmpty?: boolean
  /** onlyIfOutboxEmpty のとき、送れない行（dead letter）だけなら捨てて消してよい */
  discardDeadLetters?: boolean
}

export interface WipeResult {
  wiped: boolean
  /** 確かめたときの送る待ちの数 */
  outbox: number
  /** 確かめたときの送れない行の数 */
  deadLetters: number
}

/** 端末にある記録（最初のログインで「うつす？」を聞くかどうか） */
export interface LocalPresence {
  hasAny: boolean
  monster: boolean
  creatures: number
  stages: number
  stats: number
  tests: number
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

/** 端末をまたいで重ならない id */
export function newUid(): string {
  const c = globalThis.crypto
  if (c && typeof c.randomUUID === 'function') return c.randomUUID()
  const rnd = () => Math.random().toString(36).slice(2, 10)
  return `${Date.now().toString(36)}-${rnd()}-${rnd()}-${rnd()}`
}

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
  /** バトルで 敵として であった ことを 記録する（はじめての ときだけ 書いて true。同期もする） */
  markMet(id: string, now: number): Promise<boolean>
  /** であった 子（なかまに した子は ふくまない。ふくめるのは 見る がわ） */
  allMet(): Promise<MetRecord[]>
  getCompanion(): Promise<string | null>
  setCompanion(id: string): Promise<void>
  getSound(): Promise<SoundSettings>
  saveSound(s: SoundSettings): Promise<void>
  /** 答え・テスト記録・モンスター・設定・送る待ちをすべて消す（端末だけ。サーバーはそのまま。持ち主は のこす） */
  resetAll(): Promise<void>
  getStats(ids: string[]): Promise<Map<string, QuestionStat>>
  recordAnswer(id: string, char: string, type: QuestionType, correct: boolean, now: number): Promise<QuestionStat>
  /** 全問題の統計（弱点一覧などの後続機能用） */
  allStats(): Promise<QuestionStat[]>
  saveTestRecord(r: TestRecord): Promise<void>
  listTestRecords(): Promise<TestRecord[]>
  getStageProgress(ids: string[]): Promise<Map<string, StageProgress>>
  allStageProgress(): Promise<StageProgress[]>
  /**
   * 初めてクリアした回だけ clearedNow true（読み・書き両方で 敵を たおした = 両方 100）。経験値は足さない。
   * score は 敵を たおしたら DEFEATED_SCORE、たおせなかったら 0
   */
  recordStageTest(id: string, type: 'read' | 'write', score: number, now: number): Promise<StageOutcome>
  /**
   * ボスを 倒した（correct が total = 倒すのに 要る 正解の数 に とどいた）初回だけ clearedNow true。経験値は足さない。
   * バトル v4 から total は 問題の数ではなく 要る 正解の数（やられたら correct < total のまま）
   */
  recordBoss(id: string, correct: number, total: number, now: number): Promise<StageOutcome>
  /**
   * よみと かきが まざった ステージの バトル。score（たおしたら DEFEATED_SCORE、たおせなかったら 0）を
   * bestRead・bestWrite の 両方に 入れる（表の形は かえない）。初めて クリアした回だけ clearedNow true
   */
  recordStageBattle(id: string, score: number, now: number): Promise<StageOutcome>

  // ---- 同期 ----
  /** 送る待ちの行（積んだ順） */
  outboxEntries(): Promise<OutboxEntry[]>
  /** 送れた行を消す（seq で指定。送っている間に積みなおされた行は seq が変わるので残る） */
  removeOutbox(seqs: number[]): Promise<void>
  outboxCount(): Promise<number>
  /** サーバーの行（ある表の全部）を端末の記録と合わせる。合わせた結果がサーバーとちがう行は送る待ちに積む */
  mergeRemote<T extends TableName>(table: T, rows: readonly unknown[]): Promise<void>
  /**
   * ログアウト用: 端末の記録・送る待ち・送れない行・持ち主をすべて消す。
   * onlyIfOutboxEmpty なら、送る待ちが空か（と送れない行がないか）を同じ tx の中で確かめてから消す
   */
  wipeLocal(opts?: WipeOptions): Promise<WipeResult>
  localPresence(): Promise<LocalPresence>
  /** サーバーが受けつけなかった行を、送る待ちから送れない行の置き場へ移す */
  moveToDeadLetter(seqs: number[], error: string): Promise<void>
  deadLetters(): Promise<DeadLetter[]>
  deadLetterCount(): Promise<number>
  /** この端末の記録の持ち主（ログインしたユーザーの id）。まだなければ null */
  getOwner(): Promise<LocalOwner | null>
  /** 持ち主を記録する。あわせて「この端末は一度ログインに使われた」も記録する（消しても残る） */
  setOwner(owner: LocalOwner): Promise<void>
  /**
   * この端末で一度でもだれかがログインしたか。wipeLocal・resetAll でも消えない。
   * 一度使われた端末の「持ち主のない記録」は、ログアウト後に古いタブが書いた残りなので、「うつす？」の対象にしない
   */
  wasEverLoggedIn(): Promise<boolean>
  /**
   * ログインしないで あそぶ ために、持ち主を ゲストに する（1つの tx で 確かめて 書く）。
   * - 持ち主が ゲスト → そのまま
   * - 持ち主なし: 記録が ない・ログインを 入れる まえの 記録 → ゲストに する。
   *   一度 ログインに 使われた 端末の 持ち主の ない 残り → 送る待ち・送れない行は あずかりへ よけて 消し、ゲストに
   * - ログインした 人が 持ち主 → owned（何も かえない）
   */
  claimForGuest(): Promise<GuestClaim>
  /** あずかりの 記録（なければ null） */
  orphans(): Promise<OrphanRecords | null>
  /**
   * あずかりの 記録が この人の もの（たぶんの 持ち主と 同じ）なら、送る待ちに もどして true。
   * 端末の 持ち主も この人の ときだけ（ほかの 人の 記録には まぜない）
   */
  restoreOrphansFor(userId: string): Promise<boolean>
  /** あずかりの 記録を 捨てる（保護者が 確かめた あと） */
  discardOrphans(): Promise<void>
  /**
   * 記録を 書く まえに 呼ぶ 確かめ（いまの 持ち主を わたす）。false なら 書かずに WriteBlockedError。
   * 返すのは 解除。ログインの しくみが ないとき（テスト・ログインなしの ビルド）は 設定しない
   */
  setWriteGuard(guard: WriteGuard): () => void
}

type ProfileKey = 'monster' | 'sound' | 'companion' | 'owner' | 'device' | 'orphans'

/** profile 表の行の中身（companion・sound の updatedAt は同期の「新しいほう」に使う。古い行には無い） */
interface ProfileValues {
  monster: MonsterProfile
  companion: { id: string; updatedAt?: number }
  sound: SoundSettings & { updatedAt?: number }
  owner: LocalOwner
  /** lastOwner: さいごに 端末を 消した（ログアウトした）ときの 持ち主（あずかりの 記録の たぶんの 持ち主） */
  device: { everLoggedIn: boolean; lastOwner?: LocalOwner | null }
  orphans: OrphanRecords
}

interface KV<T> {
  get(id: string): Promise<T | undefined>
  bulkGet(ids: string[]): Promise<(T | undefined)[]>
  all(): Promise<T[]>
  put(row: T): Promise<void>
  count(): Promise<number>
}

/** 永続化の差し替え口。Store のロジックは IndexedDB でもメモリでも共通。 */
interface Backend {
  stats: KV<QuestionStat>
  stages: KV<StageProgress>
  creatures: KV<CreatureRecord>
  met: KV<MetRecord>
  tests: { all(): Promise<TestRecord[]>; add(r: TestRecord): Promise<void>; count(): Promise<number> }
  profile: {
    get<K extends ProfileKey>(key: K): Promise<ProfileValues[K] | undefined>
    put<K extends ProfileKey>(key: K, value: ProfileValues[K]): Promise<void>
  }
  outbox: {
    /** 同じ table・key の古い行を消してから積む */
    put(e: Omit<OutboxEntry, 'seq'>): Promise<void>
    all(): Promise<OutboxEntry[]>
    remove(seqs: number[]): Promise<void>
    count(): Promise<number>
  }
  deadletter: {
    add(e: Omit<DeadLetter, 'id'>): Promise<void>
    all(): Promise<DeadLetter[]>
    count(): Promise<number>
  }
  /** すべての表を空にする（tx の中で呼ぶ） */
  clear(): Promise<void>
  /** 読み→更新→書き（と送る待ちへの積みこみ）を不可分に行う。入れ子にしない */
  tx<R>(fn: () => Promise<R>): Promise<R>
}

const pickSound = (s: Partial<SoundSettings>): Partial<SoundSettings> => {
  const out: Partial<SoundSettings> = {}
  if (s.bgmOn !== undefined) out.bgmOn = s.bgmOn
  if (s.seOn !== undefined) out.seOn = s.seOn
  if (s.bgmVolume !== undefined) out.bgmVolume = s.bgmVolume
  if (s.seVolume !== undefined) out.seVolume = s.seVolume
  return out
}

function createStore(b: Backend, available: boolean, clock: () => number = Date.now): Store {
  const enqueue = <T extends TableName>(table: T, row: RowOf[T]) => b.outbox.put({ table, key: keyOf(table, row), row, at: clock() })

  let guard: WriteGuard | null = null
  const ownerOf = (o: LocalOwner | undefined): LocalOwner | null =>
    o && typeof o.id === 'string' ? { id: o.id, email: o.email ?? null } : null
  const readOwner = async (): Promise<LocalOwner | null> => ownerOf(await b.profile.get('owner'))
  /**
   * 遊びの 記録を 書く まえの 確かめ（tx の中で呼ぶ）。
   * 注意: Dexie の tx の 中では async 関数を ふかく 重ねて 待たない（tx を 見うしなって 早く コミットされる）。
   * なので 持ち主は b.profile.get を じかに 待って 読む
   */
  const checkWrite = async () => {
    const owner = ownerOf(await b.profile.get('owner'))
    if (guard && !guard(owner)) throw new WriteBlockedError()
  }
  /** 遊びの 記録を 書く tx（はじめに 持ち主を 確かめる） */
  const wtx = <R>(fn: () => Promise<R>) =>
    b.tx(async () => {
      await checkWrite()
      return fn()
    })

  const readLocalProfile = async (): Promise<LocalProfile> => {
    const [m, c, s] = await Promise.all([b.profile.get('monster'), b.profile.get('companion'), b.profile.get('sound')])
    const out: LocalProfile = {}
    if (m) out.monster = { species: m.species, chosenAt: m.chosenAt }
    if (c) out.companion = { id: c.id, updatedAt: c.updatedAt ?? 0 }
    if (s) out.sound = { ...DEFAULT_SOUND, ...pickSound(s), updatedAt: s.updatedAt ?? 0 }
    return out
  }
  const enqueueProfile = async () => enqueue('profiles', profileToRow(await readLocalProfile()))

  /**
   * すべて消す。ただし「この端末は一度ログインに使われた」の印（と、消す まえの ログインした 持ち主）と
   * あずかりの 記録は 残す（tx の中で呼ぶ）
   */
  const clearKeepingDevice = async () => {
    const device = await b.profile.get('device')
    const owner = ownerOf(await b.profile.get('owner'))
    const orphans = await b.profile.get('orphans')
    await b.clear()
    if (device) {
      const lastOwner = owner && !isGuestOwner(owner) ? owner : (device.lastOwner ?? null)
      await b.profile.put('device', { ...device, lastOwner })
    }
    if (orphans) await b.profile.put('orphans', orphans)
  }

  /**
   * monster 行・最初のモンスターの記録・相棒をそろえる（tx の中で呼ぶ）。
   * species があれば未選択のときだけ選ぶ。monster 行があるのに記録や相棒が欠けていれば補う（途中で壊れた古いデータの修復）。
   */
  const ensureStarter = async (species: Species | undefined, now: number): Promise<MonsterProfile | undefined> => {
    // 書く ときだけ 持ち主を 確かめる（読むだけの getMonster は 止めない）
    // 書く ときだけ 持ち主を 確かめる（読むだけの getMonster は 止めない）
    const owner = ownerOf(await b.profile.get('owner'))
    const beforeWrite = () => {
      if (guard && !guard(owner)) throw new WriteBlockedError()
    }
    let m = await b.profile.get('monster')
    let profileChanged = false
    if (!m) {
      if (!species) return undefined
      beforeWrite()
      m = { species, maxLearned: 0, chosenAt: now, exp: 0 }
      await b.profile.put('monster', m)
      profileChanged = true
    }
    if (!(await b.creatures.get(m.species))) {
      beforeWrite()
      const c: CreatureRecord = { id: m.species, exp: 0, count: 1, firstCaughtAt: m.chosenAt }
      await b.creatures.put(c)
      await enqueue('creatures', creatureToRow(c))
    }
    if (!(await b.profile.get('companion'))) {
      beforeWrite()
      await b.profile.put('companion', { id: m.species, updatedAt: species ? now : clock() })
      profileChanged = true
    }
    if (profileChanged) await enqueueProfile()
    return m
  }

  const updateStage = <R>(id: string, fn: (cur: StageProgress | undefined) => { stage: StageProgress; result: R }) =>
    wtx(async () => {
      const out = fn(await b.stages.get(id))
      await b.stages.put(out.stage)
      await enqueue('stage_progress', stageToRow(out.stage))
      return out.result
    })

  const updateCreature = <R>(id: string, fn: (cur: CreatureRecord | undefined) => { row?: CreatureRecord; result: R }) =>
    wtx(async () => {
      const out = fn(await b.creatures.get(id))
      if (out.row) {
        await b.creatures.put(out.row)
        await enqueue('creatures', creatureToRow(out.row))
      }
      return out.result
    })

  const recordOutcome = (
    id: string,
    update: (p: StageProgress) => StageProgress,
    now: number,
    isCleared: (p: StageProgress) => boolean,
  ) =>
    updateStage<StageOutcome>(id, (cur) => {
      const before = cur ?? emptyProgress(id)
      const next = update(before)
      const clearedNow = before.clearedAt === null && isCleared(next)
      return { stage: clearedNow ? { ...next, clearedAt: now } : next, result: { clearedNow } }
    })

  /** 端末の行とサーバーの行をキーごとに合わせる（tx の中で呼ぶ） */
  const mergeKeyed = async <T extends TableName>(
    table: T,
    localRows: RowOf[T][],
    remoteRows: readonly unknown[],
    write: (merged: RowOf[T], hadLocal: boolean) => Promise<void>,
  ) => {
    const local = new Map(localRows.map((r) => [keyOf(table, r), r]))
    const remote = new Map<string, RowOf[T]>()
    for (const raw of remoteRows) {
      const r = normalizeRow(table, raw)
      remote.set(keyOf(table, r), r)
    }
    for (const key of new Set([...local.keys(), ...remote.keys()])) {
      const l = local.get(key)
      const r = remote.get(key)
      const merged = mergeRow(table, l, r)
      if (!l || !rowsEqual(merged, l)) await write(merged, !!l)
      if (!r || !rowsEqual(merged, r)) await enqueue(table, merged)
    }
  }

  const mergeProfile = async (rows: readonly unknown[]) => {
    const local = await readLocalProfile()
    const localRow = Object.keys(local).length > 0 ? profileToRow(local) : undefined
    const remoteRow = rows.length > 0 ? normalizeRow('profiles', rows[0]) : undefined
    if (!localRow && !remoteRow) return
    const merged = mergeRow('profiles', localRow, remoteRow)
    if (!localRow || !rowsEqual(merged, localRow)) {
      const p = profileFromRow(merged)
      if (p.monster && (p.monster.species !== local.monster?.species || p.monster.chosenAt !== local.monster.chosenAt)) {
        const old = await b.profile.get('monster')
        await b.profile.put('monster', { maxLearned: 0, exp: 0, ...old, species: p.monster.species, chosenAt: p.monster.chosenAt })
      }
      if (p.companion && !rowsEqual(p.companion, local.companion)) await b.profile.put('companion', p.companion)
      if (p.sound && !rowsEqual(p.sound, local.sound)) await b.profile.put('sound', p.sound)
    }
    if (!remoteRow || !rowsEqual(merged, remoteRow)) await enqueue('profiles', merged)
  }

  const mergeTable = async (table: TableName, rows: readonly unknown[]) => {
    switch (table) {
      case 'profiles':
        return mergeProfile(rows)
      case 'creatures': {
        // `met:` の 行は「であった」の 記録（端末では べつの 表）
        const [caught, met] = await Promise.all([b.creatures.all(), b.met.all()])
        const local = [...caught.filter((c) => !isMetRowId(c.id)).map(creatureToRow), ...met.map(metToRow)]
        return mergeKeyed('creatures', local, rows, (m) =>
          isMetRowId(m.id) ? b.met.put(metFromRow(m)) : b.creatures.put(creatureFromRow(m)),
        )
      }
      case 'stage_progress':
        return mergeKeyed('stage_progress', (await b.stages.all()).map(stageToRow), rows, (m) => b.stages.put(stageFromRow(m)))
      case 'question_stats':
        return mergeKeyed('question_stats', (await b.stats.all()).map(statToRow), rows, (m) => b.stats.put(statFromRow(m)))
      case 'test_records':
        // テストの記録は変えない。端末に無いものだけ足す
        return mergeKeyed('test_records', (await b.tests.all()).filter((r) => r.uid).map(testToRow), rows, async (m, hadLocal) => {
          if (!hadLocal) await b.tests.add(testFromRow(m))
        })
    }
  }

  return {
    available,
    async getMonster() {
      const m = await b.tx(() => ensureStarter(undefined, 0))
      if (!m) return null
      return { ...m, exp: (await b.creatures.get(m.species))?.exp ?? 0 }
    },
    async chooseMonster(species, now) {
      const m = (await b.tx(() => ensureStarter(species, now))) as MonsterProfile
      return { ...m, exp: (await b.creatures.get(m.species))?.exp ?? 0 }
    },
    allCreatures: async () => (await b.creatures.all()).filter((c) => !isMetRowId(c.id)),
    markMet: (id, now) =>
      wtx(async () => {
        if (await b.met.get(id)) return false
        const m: MetRecord = { id, at: now }
        await b.met.put(m)
        await enqueue('creatures', metToRow(m))
        return true
      }),
    allMet: () => b.met.all(),
    async getCreature(id) {
      return (await b.creatures.get(id)) ?? null
    },
    addExp: (id, amount) =>
      updateCreature(id, (cur) =>
        cur
          ? { row: { ...cur, exp: cur.exp + amount }, result: { expBefore: cur.exp, expAfter: cur.exp + amount } }
          : { result: { expBefore: 0, expAfter: 0 } },
      ),
    catchCreature: (id, bonusExp, now) =>
      updateCreature<CatchOutcome>(id, (cur) => {
        if (!cur) return { row: { id, exp: 0, count: 1, firstCaughtAt: now }, result: { first: true, count: 1, expBefore: 0, expAfter: 0 } }
        const expAfter = cur.exp + bonusExp
        return { row: { ...cur, exp: expAfter, count: cur.count + 1 }, result: { first: false, count: cur.count + 1, expBefore: cur.exp, expAfter } }
      }),
    async getCompanion() {
      return (await b.profile.get('companion'))?.id ?? null
    },
    async setCompanion(id) {
      await wtx(async () => {
        await b.profile.put('companion', { id, updatedAt: clock() })
        await enqueueProfile()
      })
    },
    async getStageProgress(ids) {
      const map = new Map<string, StageProgress>()
      for (const s of await b.stages.bulkGet(ids)) if (s) map.set(s.id, s)
      return map
    },
    allStageProgress: () => b.stages.all(),
    recordStageTest: (id, type, score, now) =>
      recordOutcome(
        id,
        (p) => (type === 'read' ? { ...p, bestRead: Math.max(p.bestRead, score) } : { ...p, bestWrite: Math.max(p.bestWrite, score) }),
        now,
        (p) => stageDefeated(p, 'read') && stageDefeated(p, 'write'),
      ),
    recordBoss: (id, correct, total, now) =>
      recordOutcome(id, (p) => ({ ...p, bossBest: Math.max(p.bossBest, correct) }), now, () => total > 0 && correct >= total),
    recordStageBattle: (id, score, now) =>
      recordOutcome(
        id,
        (p) => ({ ...p, bestRead: Math.max(p.bestRead, score), bestWrite: Math.max(p.bestWrite, score) }),
        now,
        (p) => stageDefeated(p, 'read') && stageDefeated(p, 'write'),
      ),
    async getSound() {
      const s = await b.profile.get('sound')
      return { ...DEFAULT_SOUND, ...pickSound(s ?? {}) }
    },
    async saveSound(s) {
      await wtx(async () => {
        await b.profile.put('sound', {
          bgmOn: s.bgmOn,
          seOn: s.seOn,
          bgmVolume: clamp01(s.bgmVolume),
          seVolume: clamp01(s.seVolume),
          updatedAt: clock(),
        })
        await enqueueProfile()
      })
    },
    resetAll: () =>
      wtx(async () => {
        const owner = await b.profile.get('owner')
        await clearKeepingDevice()
        if (owner) await b.profile.put('owner', owner)
      }),
    async getStats(ids) {
      const found = await b.stats.bulkGet(ids)
      const map = new Map<string, QuestionStat>()
      for (const s of found) if (s) map.set(s.id, s)
      return map
    },
    recordAnswer: (id, char, type, correct, now) =>
      wtx(async () => {
        const next = applyAnswer((await b.stats.get(id)) ?? emptyStat(id, char, type), correct, now)
        await b.stats.put(next)
        await enqueue('question_stats', statToRow(next))
        return next
      }),
    allStats: () => b.stats.all(),
    async saveTestRecord(r) {
      const { id: _localId, ...rest } = r
      const withUid: TestRecord = { ...rest, uid: r.uid ?? newUid() }
      await wtx(async () => {
        await b.tests.add(withUid)
        await enqueue('test_records', testToRow(withUid))
      })
    },
    async listTestRecords() {
      // 新しい順（同時刻なら後から保存したものが先）
      return (await b.tests.all()).sort((a, c) => c.at - a.at || (c.id ?? 0) - (a.id ?? 0))
    },
    outboxEntries: () => b.outbox.all(),
    removeOutbox: (seqs) => b.outbox.remove(seqs),
    outboxCount: () => b.outbox.count(),
    mergeRemote: (table, rows) => b.tx(() => mergeTable(table, rows)),
    wipeLocal: (opts = {}) =>
      b.tx(async () => {
        const [outbox, deadLetters] = await Promise.all([b.outbox.count(), b.deadletter.count()])
        const blocked = opts.onlyIfOutboxEmpty && (outbox > 0 || (deadLetters > 0 && !opts.discardDeadLetters))
        if (!blocked) await clearKeepingDevice()
        return { wiped: !blocked, outbox, deadLetters }
      }),
    moveToDeadLetter: (seqs, error) =>
      b.tx(async () => {
        const pick = new Set(seqs)
        const entries = (await b.outbox.all()).filter((e) => pick.has(e.seq))
        for (const e of entries) await b.deadletter.add({ table: e.table, key: e.key, row: e.row, at: e.at, error })
        await b.outbox.remove(entries.map((e) => e.seq))
      }),
    deadLetters: () => b.deadletter.all(),
    deadLetterCount: () => b.deadletter.count(),
    getOwner: readOwner,
    async setOwner(owner) {
      await b.tx(async () => {
        await b.profile.put('owner', { id: owner.id, email: owner.email })
        await b.profile.put('device', { everLoggedIn: true })
      })
    },
    async wasEverLoggedIn() {
      return !!(await b.profile.get('device'))?.everLoggedIn
    },
    claimForGuest: () =>
      b.tx(async (): Promise<GuestClaim> => {
        // （tx の 中なので async 関数を 重ねずに じかに 待つ）
        const owner = ownerOf(await b.profile.get('owner'))
        const device = await b.profile.get('device')
        const pending = (await b.outbox.count()) + (await b.deadletter.count())
        if (owner) return isGuestOwner(owner) ? { kind: 'guest' } : { kind: 'owned', owner, pending }
        // 一度 ログインに 使われた 端末の 持ち主の ない 残りは、ゲストの 記録に しない（送れて いれば 消す）。
        // ログインを 入れる まえに あそんだ 記録（印が ない）は この 端末の ゲストの 記録
        if (device?.everLoggedIn) {
          if (pending > 0) {
            // 送れて いない 残りは あずかりへ よける（勝手に 捨てない・ゲストに まぜない）
            const outbox = await b.outbox.all()
            const dead = await b.deadletter.all()
            const prev = await b.profile.get('orphans')
            const rows = [...(prev?.rows ?? []), ...[...outbox, ...dead].map((e) => ({ table: e.table, key: e.key, row: e.row, at: e.at }))]
            await b.profile.put('orphans', { owner: prev?.owner ?? device.lastOwner ?? null, rows, at: clock() })
          }
          await clearKeepingDevice()
        }
        // ゲストの 持ち主は「ログインに 使われた」の 印を つけない（setOwner とは べつ）
        await b.profile.put('owner', { ...GUEST_OWNER })
        return { kind: 'guest' }
      }),
    async orphans() {
      const o = await b.profile.get('orphans')
      return o && Array.isArray(o.rows) && o.rows.length > 0 ? o : null
    },
    restoreOrphansFor: (userId) =>
      b.tx(async () => {
        const o = await b.profile.get('orphans')
        const owner = ownerOf(await b.profile.get('owner'))
        if (!o || !o.owner || o.owner.id !== userId || owner?.id !== userId) return false
        // 同じ 行が 送る待ちに あれば 合わせてから 積む（新しい ほうを 消さない）
        const waiting = new Map((await b.outbox.all()).map((e) => [`${e.table}\u0000${e.key}`, e]))
        for (const r of o.rows) {
          const cur = waiting.get(`${r.table}\u0000${r.key}`)
          const row = cur ? mergeRow(r.table, cur.row as never, r.row as never) : r.row
          await b.outbox.put({ table: r.table, key: r.key, row, at: cur ? Math.max(cur.at, r.at) : r.at })
        }
        await b.profile.put('orphans', { ...o, rows: [] })
        return true
      }),
    discardOrphans: () =>
      b.tx(async () => {
        const o = await b.profile.get('orphans')
        if (o) await b.profile.put('orphans', { ...o, rows: [] })
      }),
    setWriteGuard(g) {
      guard = g
      return () => {
        if (guard === g) guard = null
      }
    },
    async localPresence() {
      const [monster, creatures, stages, stats, tests] = await Promise.all([
        b.profile.get('monster'),
        b.creatures.count(),
        b.stages.count(),
        b.stats.count(),
        b.tests.count(),
      ])
      const hasAny = !!monster || creatures + stages + stats + tests > 0
      return { hasAny, monster: !!monster, creatures, stages, stats, tests }
    },
  }
}

function memoryKV<T extends { id: string }>(): KV<T> & { map: Map<string, T> } {
  const map = new Map<string, T>()
  return {
    map,
    get: async (id) => map.get(id),
    bulkGet: async (ids) => ids.map((id) => map.get(id)),
    all: async () => [...map.values()],
    put: async (row) => {
      map.set(row.id, row)
    },
    count: async () => map.size,
  }
}

function memoryBackend(): Backend {
  const stats = memoryKV<QuestionStat>()
  const stages = memoryKV<StageProgress>()
  const creatures = memoryKV<CreatureRecord>()
  const met = memoryKV<MetRecord>()
  const tests: TestRecord[] = []
  const profile = new Map<ProfileKey, unknown>()
  let outbox: OutboxEntry[] = []
  const deadletter: DeadLetter[] = []
  let nextDeadId = 1
  let nextTestId = 1
  let nextSeq = 1
  // tx を1つずつ順に走らせる（読み→書きの間に別の更新が割りこまないように）
  let chain: Promise<unknown> = Promise.resolve()
  return {
    stats,
    stages,
    creatures,
    met,
    tests: {
      all: async () => tests.slice(),
      add: async (r) => {
        tests.push({ ...r, id: nextTestId++ })
      },
      count: async () => tests.length,
    },
    profile: {
      get: async <K extends ProfileKey>(key: K) => profile.get(key) as ProfileValues[K] | undefined,
      put: async (key, value) => {
        profile.set(key, value)
      },
    },
    outbox: {
      put: async (e) => {
        outbox = outbox.filter((o) => !(o.table === e.table && o.key === e.key))
        outbox.push({ ...e, seq: nextSeq++ })
      },
      all: async () => outbox.slice(),
      remove: async (seqs) => {
        const drop = new Set(seqs)
        outbox = outbox.filter((o) => !drop.has(o.seq))
      },
      count: async () => outbox.length,
    },
    deadletter: {
      add: async (e) => {
        deadletter.push({ ...e, id: nextDeadId++ })
      },
      all: async () => deadletter.slice(),
      count: async () => deadletter.length,
    },
    async clear() {
      stats.map.clear()
      stages.map.clear()
      creatures.map.clear()
      met.map.clear()
      tests.length = 0
      profile.clear()
      outbox = []
      deadletter.length = 0
    },
    tx<R>(fn: () => Promise<R>) {
      const run = chain.then(fn, fn)
      chain = run.catch(() => {})
      return run
    },
  }
}

type KanzyDb = Dexie & {
  stats: EntityTable<QuestionStat, 'id'>
  tests: EntityTable<TestRecord, 'id'>
  profile: EntityTable<{ key: ProfileKey }, 'key'>
  stageProgress: EntityTable<StageProgress, 'id'>
  creatures: EntityTable<CreatureRecord, 'id'>
  met: EntityTable<MetRecord, 'id'>
  outbox: EntityTable<OutboxEntry, 'seq'>
  deadletter: EntityTable<DeadLetter, 'id'>
}

/** テスト用: IndexedDB を使わないメモリだけのストア */
export function createMemoryStore(opts: { now?: () => number } = {}): Store {
  return createStore(memoryBackend(), false, opts.now)
}

function dexieKV<T extends { id: string }>(table: EntityTable<T, 'id'>): KV<T> {
  // 主キーは文字列の id（EntityTable の汎用の id 型を Store で使う形にそろえる）
  const t = table as unknown as Table<T, string, T>
  return {
    get: (id) => t.get(id),
    bulkGet: (ids) => t.bulkGet(ids),
    all: () => t.toArray(),
    put: async (row) => {
      await t.put(row)
    },
    count: () => t.count(),
  }
}

function dexieBackend(db: KanzyDb): Backend {
  const all = [db.stats, db.tests, db.profile, db.stageProgress, db.creatures, db.met, db.outbox, db.deadletter]
  return {
    stats: dexieKV<QuestionStat>(db.stats),
    stages: dexieKV<StageProgress>(db.stageProgress),
    creatures: dexieKV<CreatureRecord>(db.creatures),
    met: dexieKV<MetRecord>(db.met),
    tests: {
      all: () => db.tests.toArray(),
      add: async (r) => {
        await db.tests.add(r)
      },
      count: () => db.tests.count(),
    },
    profile: {
      async get<K extends ProfileKey>(key: K) {
        const row = await db.profile.get(key)
        if (!row) return undefined
        const { key: _k, ...rest } = row as { key: ProfileKey } & Record<string, unknown>
        return rest as unknown as ProfileValues[K]
      },
      async put(key, value) {
        await db.profile.put({ ...value, key } as { key: ProfileKey })
      },
    },
    outbox: {
      async put(e) {
        await db.outbox.where('[table+key]').equals([e.table, e.key]).delete()
        await db.outbox.add(e as OutboxEntry)
      },
      all: () => db.outbox.toArray(),
      async remove(seqs) {
        await db.outbox.bulkDelete(seqs)
      },
      count: () => db.outbox.count(),
    },
    deadletter: {
      async add(e) {
        await db.deadletter.add(e as DeadLetter)
      },
      all: () => db.deadletter.toArray(),
      count: () => db.deadletter.count(),
    },
    async clear() {
      await Promise.all(all.map((t) => t.clear()))
    },
    tx: (fn) => db.transaction('rw', all, fn),
  }
}

const PROBE_ID = '__probe__'

const OPEN_TIMEOUT_MS = 3000

// DB 名は旧名 'kanzy' のまま（アプリ名をエレモンに変えても、今までの記録を残すため）
export async function openStore(name = 'kanzy', timeoutMs = OPEN_TIMEOUT_MS): Promise<Store> {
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
    db.version(5)
      .stores({
        stats: 'id, char',
        tests: '++id, at, uid',
        profile: 'key',
        stageProgress: 'id',
        creatures: 'id',
        outbox: '++seq, [table+key]',
      })
      .upgrade(async (tx) => {
        // サーバーと同期するため、今までのテストの記録に端末をまたいで一意の id を付ける
        await tx
          .table('tests')
          .toCollection()
          .modify((r: TestRecord) => {
            if (!r.uid) r.uid = newUid()
          })
      })
    // サーバーが受けつけなかった行の置き場
    db.version(6).stores({
      stats: 'id, char',
      tests: '++id, at, uid',
      profile: 'key',
      stageProgress: 'id',
      creatures: 'id',
      outbox: '++seq, [table+key]',
      deadletter: '++id',
    })
    // バトルで であった子（サーバーでは creatures 表の `met:` の 行）
    db.version(7).stores({
      stats: 'id, char',
      tests: '++id, at, uid',
      profile: 'key',
      stageProgress: 'id',
      creatures: 'id',
      met: 'id',
      outbox: '++seq, [table+key]',
      deadletter: '++id',
    })
    // open() が応答しない環境でアプリが固まらないよう時間切れでメモリに切り替える
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`IndexedDB open timed out after ${timeoutMs}ms`)), timeoutMs)
    })
    await Promise.race([db.open(), timeout])
    // 書き込めない環境（プライベートブラウズ等）を検出するための書き込み確認
    await db.stats.put(emptyStat(PROBE_ID, '', 'read'))
    await db.stats.delete(PROBE_ID)
    // 永続ストレージを要求（ブラウザによる自動削除を避ける）。待たない。けっかは persist.ts が 記録する
    void requestPersist()
    return createStore(dexieBackend(db), true)
  } catch (e) {
    console.warn('IndexedDB is unavailable; using in-memory store', e)
    return createStore(memoryBackend(), false)
  } finally {
    clearTimeout(timer)
  }
}
