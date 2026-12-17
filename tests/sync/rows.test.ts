import { describe, expect, it } from 'vitest'
import {
  COLUMNS,
  TABLES,
  creatureFromRow,
  creatureToRow,
  keyOf,
  mergeRow,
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
  type CreatureRow,
  type ProfileRow,
  type StageRow,
  type StatRow,
  type TestRow,
} from '../../src/sync/rows'
import type { CreatureRecord, StageProgress, TestRecord } from '../../src/storage/db'
import type { QuestionStat } from '../../src/core/weakness'

describe('row conversion round trips', () => {
  it('creatures', () => {
    const c: CreatureRecord = { id: 'byakko', exp: 120, count: 3, firstCaughtAt: 1000 }
    const row = creatureToRow(c)
    expect(row).toEqual({ id: 'byakko', exp: 120, count: 3, first_caught_at: 1000 })
    expect(creatureFromRow(row)).toEqual(c)
  })

  it('stage progress', () => {
    const s: StageProgress = { id: 's1', bestRead: 100, bestWrite: 80, bestPractice: 4, bossBest: 0, clearedAt: null }
    const row = stageToRow(s)
    expect(row).toEqual({ id: 's1', best_read: 100, best_write: 80, best_practice: 4, boss_best: 0, cleared_at: null })
    expect(stageFromRow(row)).toEqual(s)
  })

  it('question stats', () => {
    const q: QuestionStat = { id: 'q1:read', char: '日', type: 'read', wrong: 2, right: 5, weakness: 0.5, lastCorrect: true, lastAt: 99 }
    const row = statToRow(q)
    expect(row).toEqual({ id: 'q1:read', char: '日', type: 'read', wrong: 2, right: 5, weakness: 0.5, last_correct: true, last_at: 99 })
    expect(statFromRow(row)).toEqual(q)
  })

  it('test records use the stable uid as id and keep optional fields', () => {
    const r: TestRecord = {
      uid: 'u-1',
      at: 5,
      grade: 2,
      type: 'write',
      score: 3,
      max: 4,
      items: [{ questionId: 'q', char: '月', correct: false }],
      stageId: 's2',
      kind: 'stage',
    }
    const row = testToRow(r)
    expect(row).toEqual({ id: 'u-1', at: 5, grade: 2, type: 'write', kind: 'stage', stage_id: 's2', score: 3, max: 4, items: r.items })
    expect(testFromRow(row)).toEqual(r)
    const plain: TestRecord = { uid: 'u-2', at: 1, grade: 1, type: 'read', score: 0, max: 1, items: [] }
    const plainRow = testToRow(plain)
    expect(plainRow).toMatchObject({ kind: null, stage_id: null })
    expect(testFromRow(plainRow)).toEqual(plain)
  })

  it('test records without a uid cannot be converted', () => {
    expect(() => testToRow({ at: 1, grade: 1, type: 'read', score: 0, max: 1, items: [] })).toThrow()
  })

  it('profile', () => {
    const local = {
      monster: { species: 'byakko' as const, chosenAt: 10 },
      companion: { id: 'x', updatedAt: 20 },
      sound: { bgmOn: false, seOn: true, bgmVolume: 0.1, seVolume: 0.2, updatedAt: 30 },
    }
    const row = profileToRow(local)
    expect(row).toEqual({
      name: null,
      name_at: null,
      starter: 'byakko',
      starter_at: 10,
      companion: 'x',
      companion_at: 20,
      sound: { bgmOn: false, seOn: true, bgmVolume: 0.1, seVolume: 0.2 },
      sound_at: 30,
    })
    expect(profileFromRow(row)).toEqual(local)
    expect(profileToRow({})).toEqual({ name: null, name_at: null, starter: null, starter_at: null, companion: null, companion_at: null, sound: null, sound_at: null })
    const named = { name: { name: 'たろう', updatedAt: 5 } }
    expect(profileToRow(named)).toMatchObject({ name: 'たろう', name_at: 5 })
    expect(profileFromRow(profileToRow(named))).toEqual(named)
    expect(profileFromRow(profileToRow({}))).toEqual({})
  })

  it('keyOf uses id, and a fixed key for the single profile row', () => {
    expect(keyOf('creatures', { id: 'a', exp: 0, count: 1, first_caught_at: 0 })).toBe('a')
    expect(keyOf('profiles', profileToRow({}))).toBe('profile')
  })

  it('normalizeRow drops server-only columns', () => {
    const fromServer = { user_id: 'u', updated_at: 'x', id: 'a', exp: 1, count: 1, first_caught_at: 2 }
    expect(normalizeRow('creatures', fromServer)).toEqual({ id: 'a', exp: 1, count: 1, first_caught_at: 2 })
  })

  it('every table has a column list', () => {
    for (const t of TABLES) expect(COLUMNS[t].length).toBeGreaterThan(0)
  })
})

describe('mergeRow', () => {
  it('creatures: larger exp/count, earlier non-null first_caught_at', () => {
    const a: CreatureRow = { id: 'x', exp: 100, count: 1, first_caught_at: 50 }
    const b: CreatureRow = { id: 'x', exp: 40, count: 3, first_caught_at: 20 }
    expect(mergeRow('creatures', a, b)).toEqual({ id: 'x', exp: 100, count: 3, first_caught_at: 20 })
    expect(mergeRow('creatures', b, a)).toEqual({ id: 'x', exp: 100, count: 3, first_caught_at: 20 })
    expect(mergeRow('creatures', { ...a, first_caught_at: null }, b).first_caught_at).toBe(20)
    expect(mergeRow('creatures', a, { ...b, first_caught_at: null }).first_caught_at).toBe(50)
  })

  it('stage progress: best scores larger, cleared_at earlier non-null', () => {
    const a: StageRow = { id: 's', best_read: 100, best_write: 60, best_practice: 2, boss_best: 0, cleared_at: null }
    const b: StageRow = { id: 's', best_read: 70, best_write: 100, best_practice: 5, boss_best: 8, cleared_at: 30 }
    expect(mergeRow('stage_progress', a, b)).toEqual({ id: 's', best_read: 100, best_write: 100, best_practice: 5, boss_best: 8, cleared_at: 30 })
    expect(mergeRow('stage_progress', { ...a, cleared_at: 10 }, b).cleared_at).toBe(10)
    expect(mergeRow('stage_progress', { ...a, cleared_at: 40 }, b).cleared_at).toBe(30)
  })

  it('question stats: counts larger, weakness and last_correct from the newer last_at', () => {
    const local: StatRow = { id: 'q', char: '日', type: 'read', wrong: 3, right: 1, weakness: 2, last_correct: false, last_at: 100 }
    const remote: StatRow = { id: 'q', char: '日', type: 'read', wrong: 1, right: 4, weakness: 0, last_correct: true, last_at: 200 }
    expect(mergeRow('question_stats', local, remote)).toEqual({ ...remote, wrong: 3, right: 4 })
    expect(mergeRow('question_stats', remote, local)).toEqual({ ...remote, wrong: 3, right: 4 })
    expect(mergeRow('question_stats', { ...local, last_at: null }, { ...remote, last_at: null }).weakness).toBe(2)
  })

  it('test records: either side, never altered', () => {
    const r: TestRow = { id: 'u', at: 1, grade: 1, type: 'read', kind: null, stage_id: null, score: 1, max: 2, items: [] }
    expect(mergeRow('test_records', r, undefined)).toEqual(r)
    expect(mergeRow('test_records', undefined, r)).toEqual(r)
  })

  it('profiles: earlier starter, newer companion and sound', () => {
    const local: ProfileRow = { name: 'a', name_at: 3, starter: 'suzaku', starter_at: 50, companion: 'a', companion_at: 100, sound: { bgmOn: true, seOn: true, bgmVolume: 1, seVolume: 1 }, sound_at: 10 }
    const remote: ProfileRow = { name: 'b', name_at: 2, starter: 'byakko', starter_at: 20, companion: 'b', companion_at: 90, sound: { bgmOn: false, seOn: false, bgmVolume: 0, seVolume: 0 }, sound_at: 20 }
    expect(mergeRow('profiles', local, remote)).toEqual({
      name: 'a',
      name_at: 3,
      starter: 'byakko',
      starter_at: 20,
      companion: 'a',
      companion_at: 100,
      sound: remote.sound,
      sound_at: 20,
    })
    const empty: ProfileRow = { name: null, name_at: null, starter: null, starter_at: null, companion: null, companion_at: null, sound: null, sound_at: null }
    expect(mergeRow('profiles', empty, remote)).toEqual(remote)
    expect(mergeRow('profiles', local, empty)).toEqual(local)
  })

  it('profiles: companion and sound with no update time on both sides (old rows) prefer the server', () => {
    const local: ProfileRow = { name: 'a', name_at: 0, starter: 's', starter_at: 1, companion: 'a', companion_at: 0, sound: { bgmOn: true, seOn: true, bgmVolume: 1, seVolume: 1 }, sound_at: null }
    const remote: ProfileRow = { name: 'b', name_at: null, starter: 's', starter_at: 1, companion: 'b', companion_at: 0, sound: { bgmOn: false, seOn: false, bgmVolume: 0, seVolume: 0 }, sound_at: 0 }
    const merged = mergeRow('profiles', local, remote)
    expect(merged.companion).toBe('b')
    expect(merged.name).toBe('b')
    expect(merged.sound).toEqual(remote.sound)
    // 同じ（0 でない）日時なら今までどおり端末
    expect(mergeRow('profiles', { ...local, companion_at: 5 }, { ...remote, companion_at: 5 }).companion).toBe('a')
  })

  it('rows the app sends stay inside the schema size checks', () => {
    // schema.sql: items は 65536 バイト未満、char は16文字まで、stage_id は64文字まで
    const items = Array.from({ length: 200 }, (_, i) => ({ questionId: `g6-${String(i).padStart(4, '0')}-write`, char: '讃', correct: i % 2 === 0 }))
    const row = testToRow({ uid: crypto.randomUUID(), at: 1, grade: 6, type: 'write', score: 100, max: 200, items, stageId: 'g6-99', kind: 'stage' })
    expect(new TextEncoder().encode(JSON.stringify(row.items)).length).toBeLessThan(65536)
    expect(row.stage_id!.length).toBeLessThanOrEqual(64)
  })

  it('a missing side yields the other (normalized)', () => {
    const c: CreatureRow = { id: 'x', exp: 1, count: 1, first_caught_at: 1 }
    expect(mergeRow('creatures', undefined, { ...c, user_id: 'u' } as CreatureRow)).toEqual(c)
    expect(() => mergeRow('creatures', undefined, undefined)).toThrow()
  })

  it('merging is never lower than either side for numeric progress', () => {
    const a: CreatureRow = { id: 'x', exp: 7, count: 2, first_caught_at: 3 }
    const b: CreatureRow = { id: 'x', exp: 9, count: 1, first_caught_at: 4 }
    const m = mergeRow('creatures', a, b)
    expect(m.exp).toBeGreaterThanOrEqual(Math.max(a.exp, b.exp))
    expect(m.count).toBeGreaterThanOrEqual(Math.max(a.count, b.count))
  })
})

describe('rowsEqual', () => {
  it('compares nested values and ignores key order', () => {
    expect(rowsEqual({ a: 1, b: { c: [1, 2] } }, { b: { c: [1, 2] }, a: 1 })).toBe(true)
    expect(rowsEqual({ a: 1, b: { c: [1, 2] } }, { a: 1, b: { c: [2, 1] } })).toBe(false)
    expect(rowsEqual({ a: null }, { a: undefined })).toBe(false)
  })
})
