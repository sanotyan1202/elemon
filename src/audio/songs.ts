/** 音符: [MIDI の音の高さ（0 = 休み）, 拍の長さ] */
export type Note = readonly [pitch: number, beats: number]

export interface Track {
  wave: 'square' | 'triangle'
  gain: number
  notes: readonly Note[]
}

export interface Song {
  bpm: number
  loop: boolean
  /** どのパートも拍の合計が同じ長さ */
  tracks: readonly Track[]
}

/** 8分音符 (0.5拍) を並べる */
const eighths = (...pitches: number[]): Note[] => pitches.map((p) => [p, 0.5] as const)

/** ホーム: 明るくゆったり。ハ長調、8小節、♩=100 */
const home: Song = {
  bpm: 100,
  loop: true,
  tracks: [
    {
      wave: 'square',
      gain: 0.5,
      notes: [
        // C
        [76, 1], [79, 1], [84, 2],
        // G
        [83, 1], [79, 1], [74, 2],
        // Am
        [81, 1], [76, 1], [72, 2],
        // F
        [77, 1], [81, 1], [79, 2],
        // C
        [79, 1], [76, 1], [72, 1], [76, 1],
        // G
        [74, 1], [79, 1], [83, 2],
        // F
        [81, 1], [77, 1], [74, 1], [77, 1],
        // G -> C
        [74, 1], [71, 1], [72, 2],
      ],
    },
    {
      wave: 'triangle',
      gain: 0.9,
      notes: [
        [48, 2], [55, 2],
        [43, 2], [50, 2],
        [45, 2], [52, 2],
        [41, 2], [48, 2],
        [48, 2], [55, 2],
        [43, 2], [50, 2],
        [41, 2], [48, 2],
        [43, 2], [48, 2],
      ],
    },
  ],
}

/** 戦い: 速く勇ましい。ハ長調、8小節、♩=156 */
const battle: Song = {
  bpm: 156,
  loop: true,
  tracks: [
    {
      wave: 'square',
      gain: 0.45,
      notes: [
        // C
        ...eighths(72, 76, 79, 76, 72, 76, 79, 84),
        // C
        ...eighths(84, 79, 76, 79, 84, 79, 76, 72),
        // F
        ...eighths(77, 81, 84, 81, 77, 81, 84, 81),
        // G
        ...eighths(74, 79, 83, 79, 74, 79, 83, 86),
        // C
        ...eighths(84, 83, 84, 79, 76, 79, 84, 79),
        // Am
        ...eighths(76, 81, 84, 81, 76, 81, 88, 84),
        // F
        ...eighths(77, 81, 84, 81, 89, 84, 81, 77),
        // G
        ...eighths(83, 79, 74, 79),
        [83, 1],
        [79, 1],
      ],
    },
    {
      wave: 'triangle',
      gain: 0.9,
      notes: [
        ...eighths(48, 60, 48, 60, 48, 60, 48, 60),
        ...eighths(48, 60, 48, 60, 48, 60, 48, 60),
        ...eighths(41, 53, 41, 53, 41, 53, 41, 53),
        ...eighths(43, 55, 43, 55, 43, 55, 43, 55),
        ...eighths(48, 60, 48, 60, 48, 60, 48, 60),
        ...eighths(45, 57, 45, 57, 45, 57, 45, 57),
        ...eighths(41, 53, 41, 53, 41, 53, 41, 53),
        ...eighths(43, 55, 43, 55, 43, 55, 43, 55),
      ],
    },
  ],
}

/** ハ長調の E・A を半音下げて、ハ短調（和声的短音階）の響きにする */
const toMinor = (p: number) => (p > 0 && (p % 12 === 4 || p % 12 === 9) ? p - 1 : p)

/** ボス: 戦いの曲を短調にして、低く・速く。♩=184 */
const boss: Song = {
  bpm: 184,
  loop: true,
  tracks: [
    // メロディ: 短調にして4度下げる（ト短調）
    { ...battle.tracks[0], gain: 0.5, notes: battle.tracks[0].notes.map(([p, b]) => [p > 0 ? toMinor(p) - 5 : 0, b] as const) },
    // ベース: 短調にして4度下げ、8分のきざみはそのまま
    { ...battle.tracks[1], gain: 1, notes: battle.tracks[1].notes.map(([p, b]) => [p > 0 ? toMinor(p) - 5 : 0, b] as const) },
  ],
}

/** 勝ち: 短いファンファーレ（ループしない） */
const win: Song = {
  bpm: 150,
  loop: false,
  tracks: [
    {
      wave: 'square',
      gain: 0.5,
      notes: [...eighths(67, 72, 76, 79, 76), [79, 0.5], [76, 0.5], [79, 2.5]],
    },
    {
      wave: 'triangle',
      gain: 0.9,
      notes: [[48, 2.5], [55, 0.5], [52, 0.5], [48, 2.5]],
    },
  ],
}

export const SONGS = { home, battle, boss, win } as const

/** 効果音の1つの音: 開始秒、長さ秒、周波数 (from -> to) */
export interface Tone {
  at: number
  dur: number
  from: number
  to?: number
  wave: 'square' | 'triangle'
}

export const SE_TONES = {
  correct: [
    { at: 0, dur: 0.1, from: 784, wave: 'square' },
    { at: 0.1, dur: 0.2, from: 1175, wave: 'square' },
  ],
  wrong: [
    { at: 0, dur: 0.15, from: 220, wave: 'square' },
    { at: 0.15, dur: 0.25, from: 165, wave: 'square' },
  ],
  attack: [{ at: 0, dur: 0.25, from: 900, to: 200, wave: 'square' }],
  enemyAttack: [{ at: 0, dur: 0.3, from: 300, to: 80, wave: 'triangle' }],
  defeat: [
    { at: 0, dur: 0.15, from: 523, wave: 'square' },
    { at: 0.15, dur: 0.15, from: 659, wave: 'square' },
    { at: 0.3, dur: 0.15, from: 784, wave: 'square' },
    { at: 0.45, dur: 0.35, from: 1047, wave: 'square' },
  ],
  levelUp: [
    { at: 0, dur: 0.12, from: 523, wave: 'square' },
    { at: 0.12, dur: 0.12, from: 659, wave: 'square' },
    { at: 0.24, dur: 0.12, from: 784, wave: 'square' },
    { at: 0.36, dur: 0.12, from: 1047, wave: 'square' },
    { at: 0.48, dur: 0.3, from: 1319, wave: 'square' },
  ],
  evolve: [
    { at: 0, dur: 0.6, from: 262, to: 1047, wave: 'triangle' },
    { at: 0.6, dur: 0.2, from: 1047, wave: 'square' },
  ],
  tap: [{ at: 0, dur: 0.06, from: 660, wave: 'square' }],
  // なぞった線が手本に ぴたっと はまる、短く明るい音
  snap: [
    { at: 0, dur: 0.05, from: 1175, wave: 'square' },
    { at: 0.05, dur: 0.1, from: 1760, wave: 'triangle' },
  ],
  // ぶぶ: やわらかい（三角波で低めに2回）
  strokeMiss: [
    { at: 0, dur: 0.1, from: 175, to: 160, wave: 'triangle' },
    { at: 0.12, dur: 0.14, from: 160, to: 140, wave: 'triangle' },
  ],
  // パワーアップ: 下から上へ、きらっと
  powerUp: [
    { at: 0, dur: 0.25, from: 392, to: 988, wave: 'triangle' },
    { at: 0.25, dur: 0.12, from: 1319, wave: 'square' },
    { at: 0.37, dur: 0.2, from: 1760, wave: 'triangle' },
  ],
  // 練習の結果: 1 は小さく、3 がいちばん はなやか
  practiceResult1: [
    { at: 0, dur: 0.15, from: 523, wave: 'triangle' },
    { at: 0.15, dur: 0.3, from: 659, wave: 'triangle' },
  ],
  practiceResult2: [
    { at: 0, dur: 0.12, from: 523, wave: 'square' },
    { at: 0.12, dur: 0.12, from: 659, wave: 'square' },
    { at: 0.24, dur: 0.12, from: 784, wave: 'square' },
    { at: 0.36, dur: 0.35, from: 1047, wave: 'square' },
  ],
  practiceResult3: [
    { at: 0, dur: 0.12, from: 523, wave: 'square' },
    { at: 0.12, dur: 0.12, from: 659, wave: 'square' },
    { at: 0.24, dur: 0.12, from: 784, wave: 'square' },
    { at: 0.36, dur: 0.12, from: 1047, wave: 'square' },
    { at: 0.48, dur: 0.12, from: 784, wave: 'triangle' },
    { at: 0.6, dur: 0.12, from: 1047, wave: 'square' },
    { at: 0.72, dur: 0.12, from: 1319, wave: 'square' },
    { at: 0.84, dur: 0.5, from: 1568, wave: 'square' },
    { at: 0.84, dur: 0.5, from: 1047, wave: 'triangle' },
  ],
  // ステージクリア: ファンファーレ（ソ・ソ・ソ・ド〜、さいごに和音）
  stageClear: [
    { at: 0, dur: 0.1, from: 784, wave: 'square' },
    { at: 0.12, dur: 0.1, from: 784, wave: 'square' },
    { at: 0.24, dur: 0.1, from: 784, wave: 'square' },
    { at: 0.36, dur: 0.3, from: 1047, wave: 'square' },
    { at: 0.7, dur: 0.12, from: 932, wave: 'square' },
    { at: 0.84, dur: 0.12, from: 1047, wave: 'square' },
    { at: 0.98, dur: 0.6, from: 1319, wave: 'square' },
    { at: 0.98, dur: 0.6, from: 1047, wave: 'triangle' },
    { at: 0.98, dur: 0.6, from: 784, wave: 'triangle' },
  ],
  // ハートが ふわっと出る: やわらかく 上がる きらきら
  heart: [
    { at: 0, dur: 0.12, from: 1047, to: 1319, wave: 'triangle' },
    { at: 0.1, dur: 0.18, from: 1568, wave: 'triangle' },
  ],
  // なかまに なった: あたたかい 小さな ジングル（ド・ミ・ソ・ミ・ソ〜、さいごに和音）
  friend: [
    { at: 0, dur: 0.12, from: 523, wave: 'triangle' },
    { at: 0.13, dur: 0.12, from: 659, wave: 'triangle' },
    { at: 0.26, dur: 0.12, from: 784, wave: 'triangle' },
    { at: 0.39, dur: 0.12, from: 659, wave: 'triangle' },
    { at: 0.52, dur: 0.5, from: 784, wave: 'triangle' },
    { at: 0.52, dur: 0.5, from: 1047, wave: 'triangle' },
    { at: 0.52, dur: 0.5, from: 523, wave: 'triangle' },
  ],
  // 色ちがい: きらきら と高く上がって下りる音（ふつうの なかまに なった とは ちがう）
  shiny: [
    { at: 0, dur: 0.07, from: 1568, wave: 'square' },
    { at: 0.07, dur: 0.07, from: 2093, wave: 'square' },
    { at: 0.14, dur: 0.07, from: 2637, wave: 'square' },
    { at: 0.21, dur: 0.07, from: 3136, wave: 'square' },
    { at: 0.32, dur: 0.07, from: 2637, wave: 'triangle' },
    { at: 0.39, dur: 0.07, from: 3136, wave: 'triangle' },
    { at: 0.46, dur: 0.07, from: 2637, wave: 'triangle' },
    { at: 0.53, dur: 0.07, from: 3136, wave: 'triangle' },
    { at: 0.64, dur: 0.6, from: 1319, to: 2637, wave: 'triangle' },
    { at: 0.64, dur: 0.6, from: 1976, wave: 'square' },
  ],
  // レアモンスター あらわる！: ひゅーっと 上がって、きらりん と 2回 ひかる（1.5秒の 演出の うちに おわる）
  rare: [
    { at: 0, dur: 0.35, from: 523, to: 2093, wave: 'triangle' },
    { at: 0.38, dur: 0.08, from: 2637, wave: 'square' },
    { at: 0.46, dur: 0.08, from: 3520, wave: 'square' },
    { at: 0.58, dur: 0.08, from: 2637, wave: 'square' },
    { at: 0.66, dur: 0.08, from: 3520, wave: 'square' },
    { at: 0.8, dur: 0.55, from: 1760, wave: 'triangle' },
    { at: 0.8, dur: 0.55, from: 2217, wave: 'triangle' },
    { at: 0.8, dur: 0.55, from: 2637, wave: 'square' },
  ],
} as const satisfies Record<string, readonly Tone[]>
