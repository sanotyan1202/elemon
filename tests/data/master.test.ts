import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { Grade } from '../../src/core/types'

type MasterEntry = { char: string; grade: Grade; strokeCount: number; readings: string[] }

const PATH = 'data/source/kanji-master.json'
const load = (): MasterEntry[] => JSON.parse(readFileSync(PATH, 'utf8'))
const byChar = () => new Map(load().map((k) => [k.char, k]))

describe('kanji-master.json', () => {
  it('exists', () => {
    expect(existsSync(PATH)).toBe(true)
  })

  it('has 1,026 unique kanji with the per-grade counts of the 2020 table', () => {
    const list = load()
    expect(list).toHaveLength(1026)
    expect(new Set(list.map((k) => k.char)).size).toBe(1026)
    const counts = [1, 2, 3, 4, 5, 6].map((g) => list.filter((k) => k.grade === g).length)
    expect(counts).toEqual([80, 160, 200, 202, 193, 191])
  })

  it('places the 20 prefecture kanji in grade 4', () => {
    const m = byChar()
    for (const ch of '茨媛岡潟岐熊香佐埼崎滋鹿縄井沖栃奈梨阪阜') {
      expect(m.get(ch)?.grade, ch).toBe(4)
    }
  })

  it('has positive integer stroke counts', () => {
    for (const k of load()) {
      expect(Number.isInteger(k.strokeCount) && k.strokeCount > 0, k.char).toBe(true)
    }
    const m = byChar()
    expect(m.get('一')?.strokeCount).toBe(1)
    expect(m.get('上')?.strokeCount).toBe(3)
  })

  it('keeps only elementary-school readings (割り振り表 「小」)', () => {
    const m = byChar()
    const up = m.get('上')!.readings
    expect(up).toEqual(expect.arrayContaining(['じょう', 'うえ', 'あ.がる', 'のぼ.る']))
    expect(up).not.toContain('しょう')
    const life = m.get('生')!.readings
    expect(life).toEqual(expect.arrayContaining(['せい', 'い.きる', 'う.まれる']))
  })

  it('uses the 付表2 prefecture-name readings for 媛 岐 滋 阪 (no 「小」 reading in the table)', () => {
    const m = byChar()
    expect(m.get('媛')?.readings).toEqual(['ひめ'])
    expect(m.get('岐')?.readings).toEqual(['ぎ'])
    expect(m.get('滋')?.readings).toEqual(['し'])
    expect(m.get('阪')?.readings).toEqual(['さか'])
  })

  it('gives every kanji at least one reading, written in hiragana and "." only', () => {
    for (const k of load()) {
      expect(k.readings.length, k.char).toBeGreaterThan(0)
      expect(new Set(k.readings).size, k.char).toBe(k.readings.length)
      for (const r of k.readings) {
        expect(r, k.char).toMatch(/^[ぁ-ゖ]+(\.[ぁ-ゖ]+)?$/)
      }
    }
  })
})
