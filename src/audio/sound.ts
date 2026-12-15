import { DEFAULT_SOUND, type SoundSettings } from '../storage/db'
import { SE_TONES, SONGS, type Song, type Tone } from './songs'

export type Bgm = 'home' | 'battle' | 'boss' | 'win'
export type Se = 'correct' | 'wrong' | 'attack' | 'enemyAttack' | 'defeat' | 'levelUp' | 'evolve' | 'tap' | 'snap' | 'strokeMiss' | 'powerUp' | 'practiceResult1' | 'practiceResult2' | 'practiceResult3' | 'stageClear' | 'catchShake' | 'catchSuccess' | 'catchFail' | 'shiny'

export interface SoundEngine {
  /** 最初のタップで呼ぶ。AudioContext を作り/再開し、頼まれていた BGM を流す */
  unlock(): void
  /** null で止める */
  playBgm(b: Bgm | null): void
  playSe(s: Se): void
  apply(s: SoundSettings): void
  /** 画面が隠れている間 true（BGM と効果音を止める） */
  setPaused(paused: boolean): void
}

export const silentSound: SoundEngine = {
  unlock() {},
  playBgm() {},
  playSe() {},
  apply() {},
  setPaused() {},
}

/** スマホのスピーカーでうるさくならないよう、全体をひかえめにする */
const BGM_SCALE = 0.22
const SE_SCALE = 0.3
const LOOKAHEAD_SEC = 0.35
const TICK_MS = 100
const ATTACK_SEC = 0.01
const RELEASE_SEC = 0.04

const midiToHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12)

function defaultFactory(): AudioContext | null {
  const w = globalThis as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }
  const Ctor = w.AudioContext ?? w.webkitAudioContext
  return Ctor ? new Ctor() : null
}

interface BgmRun {
  name: Bgm
  stop(): void
}

export function createSoundEngine(ctxFactory: () => AudioContext | null = defaultFactory): SoundEngine {
  let settings: SoundSettings = { ...DEFAULT_SOUND }
  let ctx: AudioContext | null = null
  let bgmBus: GainNode | null = null
  let seBus: GainNode | null = null
  let unlocked = false
  let paused = false
  let requested: Bgm | null = null
  let run: BgmRun | null = null
  let stopTimer: ReturnType<typeof setTimeout> | null = null

  /** 1つの音を envelope つきで鳴らし、鳴らした oscillator を返す */
  function tone(
    c: AudioContext,
    dest: AudioNode,
    wave: Tone['wave'],
    start: number,
    dur: number,
    from: number,
    to: number | undefined,
    peak: number,
  ): OscillatorNode {
    const osc = c.createOscillator()
    const g = c.createGain()
    osc.type = wave
    osc.frequency.setValueAtTime(from, start)
    if (to !== undefined) osc.frequency.linearRampToValueAtTime(to, start + dur)
    const release = Math.min(RELEASE_SEC, dur / 2)
    g.gain.setValueAtTime(0, start)
    g.gain.linearRampToValueAtTime(peak, start + ATTACK_SEC)
    g.gain.setValueAtTime(peak, start + dur - release)
    g.gain.linearRampToValueAtTime(0, start + dur)
    osc.connect(g)
    g.connect(dest)
    osc.start(start)
    osc.stop(start + dur + 0.02)
    return osc
  }

  function startSong(name: Bgm): BgmRun {
    const c = ctx!
    const song: Song = SONGS[name]
    const spb = 60 / song.bpm
    const songGain = c.createGain()
    songGain.gain.value = 1
    songGain.connect(bgmBus!)
    const t0 = c.currentTime + 0.05
    const cursors = song.tracks.map(() => ({ i: 0, time: t0, done: false }))
    const live: OscillatorNode[] = []
    let timer: ReturnType<typeof setTimeout> | null = null
    let stopped = false

    const schedule = () => {
      if (stopped) return
      const horizon = c.currentTime + LOOKAHEAD_SEC
      song.tracks.forEach((track, ti) => {
        const cur = cursors[ti]
        while (!cur.done && cur.time < horizon) {
          const [pitch, beats] = track.notes[cur.i]
          const dur = beats * spb
          if (pitch > 0) {
            // 少し短くして、音のつぎ目をはっきりさせる
            live.push(tone(c, songGain, track.wave, cur.time, dur * 0.92, midiToHz(pitch), undefined, track.gain * 0.5))
          }
          cur.time += dur
          cur.i += 1
          if (cur.i >= track.notes.length) {
            if (song.loop) cur.i = 0
            else cur.done = true
          }
        }
      })
      if (live.length > 200) live.splice(0, live.length - 100)
      if (cursors.some((cur) => !cur.done)) timer = setTimeout(schedule, TICK_MS)
    }
    schedule()

    return {
      name,
      stop() {
        stopped = true
        if (timer) clearTimeout(timer)
        const now = c.currentTime
        try {
          songGain.gain.setValueAtTime(songGain.gain.value, now)
          songGain.gain.linearRampToValueAtTime(0, now + 0.05)
          for (const o of live) o.stop(now + 0.06)
        } catch {
          // すでに止まっている oscillator は無視する
        }
      },
    }
  }

  function sync() {
    if (stopTimer) {
      clearTimeout(stopTimer)
      stopTimer = null
    }
    const want = ctx && unlocked && settings.bgmOn && !paused ? requested : null
    if (run && run.name !== want) {
      run.stop()
      run = null
    }
    if (want && !run) {
      try {
        run = startSong(want)
      } catch (e) {
        console.warn('failed to start BGM', e)
      }
    }
  }

  function applyVolume() {
    if (bgmBus) bgmBus.gain.value = settings.bgmVolume * BGM_SCALE
    if (seBus) seBus.gain.value = settings.seVolume * SE_SCALE
  }

  /** 中断（iOS のバックグラウンド・電話など）から戻すため、running でなければ resume する */
  function resumeIfNeeded() {
    if (!ctx || ctx.state === 'running') return
    try {
      void ctx.resume?.()?.catch?.(() => {})
    } catch {
      // resume できなくても次のタップでまた試す
    }
  }

  return {
    unlock() {
      try {
        if (!ctx) {
          ctx = ctxFactory()
          if (!ctx) return
          bgmBus = ctx.createGain()
          bgmBus.connect(ctx.destination)
          seBus = ctx.createGain()
          seBus.connect(ctx.destination)
          applyVolume()
        }
        resumeIfNeeded()
        unlocked = true
        sync()
      } catch (e) {
        console.warn('audio is not available', e)
        ctx = null
      }
    },
    playBgm(b) {
      requested = b
      if (b === null) {
        // 画面の切り替えで null → 次の BGM と続くときに、曲が頭から鳴り直さないよう少し待つ
        if (!stopTimer) stopTimer = setTimeout(sync, 0)
        return
      }
      sync()
    },
    playSe(s) {
      if (!ctx || !seBus || !unlocked || !settings.seOn || paused) return
      try {
        const now = ctx.currentTime
        for (const t of SE_TONES[s] as readonly Tone[]) {
          tone(ctx, seBus, t.wave, now + t.at, t.dur, t.from, t.to, 0.6)
        }
      } catch (e) {
        console.warn('failed to play SE', e)
      }
    },
    apply(s) {
      settings = { ...s }
      applyVolume()
      sync()
    },
    setPaused(p) {
      paused = p
      if (!p) resumeIfNeeded()
      sync()
    },
  }
}
