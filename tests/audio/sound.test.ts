import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createSoundEngine } from '../../src/audio/sound'
import { SE_TONES, SONGS } from '../../src/audio/songs'

function makeParam(value = 1) {
  return {
    value,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
  }
}

function makeFakeCtx() {
  const oscillators: { start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }[] = []
  const gains: { gain: ReturnType<typeof makeParam> }[] = []
  const ctx = {
    currentTime: 0,
    state: 'suspended',
    destination: {},
    resume: vi.fn(async () => {
      ctx.state = 'running'
    }),
    createOscillator: vi.fn(() => {
      const o = {
        type: 'square',
        frequency: makeParam(440),
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      }
      oscillators.push(o)
      return o
    }),
    createGain: vi.fn(() => {
      const g = { gain: makeParam(1), connect: vi.fn(), disconnect: vi.fn() }
      gains.push(g)
      return g
    }),
  }
  return { ctx, oscillators, gains }
}

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

test('does nothing and does not throw when AudioContext is unavailable', () => {
  const engine = createSoundEngine(() => null)
  expect(() => {
    engine.unlock()
    engine.playBgm('home')
    engine.playSe('correct')
    engine.apply({ bgmOn: true, seOn: true, bgmVolume: 1, seVolume: 1 })
    engine.playBgm(null)
    vi.advanceTimersByTime(1000)
  }).not.toThrow()
  const thrower = createSoundEngine(() => {
    throw new Error('no audio')
  })
  expect(() => {
    thrower.unlock()
    thrower.playBgm('battle')
  }).not.toThrow()
})

test('starts the requested BGM only after unlock', () => {
  const { ctx, oscillators } = makeFakeCtx()
  const engine = createSoundEngine(() => ctx as unknown as AudioContext)
  engine.playBgm('home')
  vi.advanceTimersByTime(500)
  expect(oscillators).toHaveLength(0)
  engine.unlock()
  expect(oscillators.length).toBeGreaterThan(0)
  expect(ctx.resume).toHaveBeenCalled()
})

test('resumes a suspended context on a later unlock and when the page is shown again', () => {
  const { ctx } = makeFakeCtx()
  const engine = createSoundEngine(() => ctx as unknown as AudioContext)
  engine.unlock()
  expect(ctx.resume).toHaveBeenCalledTimes(1)
  engine.unlock()
  expect(ctx.resume).toHaveBeenCalledTimes(1)
  ctx.state = 'interrupted'
  engine.unlock()
  expect(ctx.resume).toHaveBeenCalledTimes(2)
  ctx.state = 'suspended'
  engine.setPaused(true)
  engine.setPaused(false)
  expect(ctx.resume).toHaveBeenCalledTimes(3)
})

test('keeps scheduling ahead while the BGM loops, and stops promptly', () => {
  const { ctx, oscillators } = makeFakeCtx()
  const engine = createSoundEngine(() => ctx as unknown as AudioContext)
  engine.unlock()
  engine.playBgm('home')
  const first = oscillators.length
  ctx.currentTime = 2
  vi.advanceTimersByTime(300)
  expect(oscillators.length).toBeGreaterThan(first)
  engine.playBgm(null)
  vi.advanceTimersByTime(10)
  const stopped = oscillators.length
  ctx.currentTime = 6
  vi.advanceTimersByTime(1000)
  expect(oscillators.length).toBe(stopped)
  expect(oscillators.some((o) => o.stop.mock.calls.length > 0)).toBe(true)
})

test('does not play BGM or SE when turned off', () => {
  const { ctx, oscillators } = makeFakeCtx()
  const engine = createSoundEngine(() => ctx as unknown as AudioContext)
  engine.unlock()
  engine.apply({ bgmOn: false, seOn: false, bgmVolume: 0.5, seVolume: 0.5 })
  engine.playBgm('battle')
  engine.playSe('correct')
  vi.advanceTimersByTime(500)
  expect(oscillators).toHaveLength(0)
  engine.apply({ bgmOn: false, seOn: true, bgmVolume: 0.5, seVolume: 0.5 })
  engine.playSe('correct')
  expect(oscillators.length).toBeGreaterThan(0)
  const n = oscillators.length
  engine.apply({ bgmOn: true, seOn: true, bgmVolume: 0.5, seVolume: 0.5 })
  expect(oscillators.length).toBeGreaterThan(n)
})

test('applies the volume to the master gain', () => {
  const { ctx, gains } = makeFakeCtx()
  const engine = createSoundEngine(() => ctx as unknown as AudioContext)
  engine.unlock()
  engine.apply({ bgmOn: true, seOn: true, bgmVolume: 0.2, seVolume: 0.4 })
  const values = gains.map((g) => g.gain.value)
  const lowBgm = values.find((v) => v > 0 && v < 1)
  expect(lowBgm).toBeDefined()
  const before = [...values]
  engine.apply({ bgmOn: true, seOn: true, bgmVolume: 1, seVolume: 1 })
  const after = gains.map((g) => g.gain.value)
  expect(after.some((v, i) => v > before[i])).toBe(true)
  engine.apply({ bgmOn: true, seOn: true, bgmVolume: 0, seVolume: 0 })
  expect(gains.slice(0, 2).every((g) => g.gain.value === 0)).toBe(true)
})

test('snap and strokeMiss play short tones', () => {
  const { ctx, oscillators } = makeFakeCtx()
  const engine = createSoundEngine(() => ctx as unknown as AudioContext)
  engine.unlock()
  engine.playSe('snap')
  const afterSnap = oscillators.length
  expect(afterSnap).toBeGreaterThan(0)
  engine.playSe('strokeMiss')
  expect(oscillators.length).toBeGreaterThan(afterSnap)
  for (const tones of [SE_TONES.snap, SE_TONES.strokeMiss]) {
    expect(Math.max(...tones.map((t) => t.at + t.dur))).toBeLessThan(0.4)
  }
})

test('the shiny sound plays and differs from the normal friend sound', () => {
  const { ctx, oscillators } = makeFakeCtx()
  const engine = createSoundEngine(() => ctx as unknown as AudioContext)
  engine.unlock()
  engine.playSe('shiny')
  expect(oscillators.length).toBe(SE_TONES.shiny.length)
  expect(SE_TONES.shiny).not.toEqual(SE_TONES.friend)
  // 色ちがいの演出（1.8秒）のうちに鳴りおわる
  expect(Math.max(...SE_TONES.shiny.map((t) => t.at + t.dur))).toBeLessThan(1.8)
})

test('the rare entrance sound plays, is its own, and ends within the 1.5 s banner', () => {
  const { ctx, oscillators } = makeFakeCtx()
  const engine = createSoundEngine(() => ctx as unknown as AudioContext)
  engine.unlock()
  engine.playSe('rare')
  expect(oscillators.length).toBe(SE_TONES.rare.length)
  expect(SE_TONES.rare).not.toEqual(SE_TONES.shiny)
  expect(Math.max(...SE_TONES.rare.map((t) => t.at + t.dur))).toBeLessThanOrEqual(1.5)
})

test('the boss song is faster and lower than the battle song', () => {
  const avg = (notes: readonly (readonly [number, number])[]) => {
    const ps = notes.map(([p]) => p).filter((p) => p > 0)
    return ps.reduce((a, b) => a + b, 0) / ps.length
  }
  expect(SONGS.boss.bpm).toBeGreaterThan(SONGS.battle.bpm)
  expect(SONGS.boss.loop).toBe(true)
  expect(avg(SONGS.boss.tracks[0].notes)).toBeLessThan(avg(SONGS.battle.tracks[0].notes))
})

test('every part of a song has the same length', () => {
  for (const song of Object.values(SONGS)) {
    const lengths = song.tracks.map((t) => t.notes.reduce((sum, [, b]) => sum + b, 0))
    expect(new Set(lengths).size).toBe(1)
  }
})
