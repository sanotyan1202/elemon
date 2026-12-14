// Pure check functions for the example sentences (used by check-data.mjs, build-grades.mjs and tests).
import { JUKUJIKUN } from './jukujikun.mjs'

const HAN = /\p{Script=Han}/u
const hasKanji = (s) => /\p{Script=Han}|々/u.test(s)
const chars = (s) => [...s]

// 連濁・半濁音: first kana of the stem
const VOICED = {
  か: ['が'], き: ['ぎ'], く: ['ぐ'], け: ['げ'], こ: ['ご'],
  さ: ['ざ'], し: ['じ'], す: ['ず'], せ: ['ぜ'], そ: ['ぞ'],
  た: ['だ'], ち: ['ぢ'], つ: ['づ'], て: ['で'], と: ['ど'],
  は: ['ば', 'ぱ'], ひ: ['び', 'ぴ'], ふ: ['ぶ', 'ぷ'], へ: ['べ', 'ぺ'], ほ: ['ぼ', 'ぽ'],
}
const SOKUON_FINAL = new Set(['つ', 'ち', 'く', 'き'])

/** Every spelling of `stem` allowed by allowSoundChange (including the stem itself). */
function soundVariants(stem) {
  const cs = chars(stem)
  if (cs.length === 0) return [stem]
  const firsts = [cs[0], ...(VOICED[cs[0]] ?? [])]
  const out = new Set()
  for (const f of firsts) {
    const a = [f, ...cs.slice(1)]
    out.add(a.join(''))
    if (a.length >= 2 && SOKUON_FINAL.has(a[a.length - 1])) out.add([...a.slice(0, -1), 'っ'].join(''))
  }
  return [...out]
}

/**
 * Can `targetReading` (+ `okurigana`) be formed from `reading` (master format, "." marks the okurigana boundary)?
 * - no ".": targetReading must equal the reading, and there must be no okurigana
 * - with ".": stem must equal targetReading and okurigana must be non-empty. If the dictionary okurigana is
 *   longer than one kana, its first kana must match (上がった / あ.がる ok, 上げた / あ.がる not); a single-kana
 *   okurigana (書く→書いた, 見る→見た) may conjugate freely.
 * - allowSoundChange: first-kana dakuten/handakuten, final つ/ち/く/き -> っ. Nothing else.
 */
export function canFormReading(reading, targetReading, okurigana, allowSoundChange = false) {
  const dot = reading.indexOf('.')
  let stem = reading
  if (dot < 0) {
    if (okurigana) return false
  } else {
    stem = reading.slice(0, dot)
    const dict = reading.slice(dot + 1)
    if (!okurigana) return false
    if (chars(dict).length > 1 && chars(okurigana)[0] !== chars(dict)[0]) return false
  }
  if (stem === targetReading) return true
  return allowSoundChange ? soundVariants(stem).includes(targetReading) : false
}

const canForm = (kanji, ex) =>
  kanji.readings.some((r) => canFormReading(r, ex.targetReading, ex.okurigana, ex.allowSoundChange === true))

function targetOf(ex) {
  const targets = Array.isArray(ex.segments) ? ex.segments.filter((s) => s.target) : []
  return targets.length === 1 && chars(targets[0].t).length === 1 ? targets[0] : undefined
}

const sentenceText = (ex) => ex.segments.map((s) => s.t).join('')

/** Is the target part of a 熟字訓 word in the sentence? Returns the word or undefined. */
function jukujikunHit(ex) {
  let pos = 0
  let targetPos = -1
  const spans = []
  for (const s of ex.segments) {
    if (s.target) targetPos = pos
    spans.push({ start: pos, end: pos + s.t.length, reading: s.r ?? s.t })
    pos += s.t.length
  }
  const text = sentenceText(ex)
  for (const { word, reading } of JUKUJIKUN) {
    for (let i = text.indexOf(word); i >= 0; i = text.indexOf(word, i + 1)) {
      if (targetPos < i || targetPos >= i + word.length) continue
      // the reading of the span as written in this sentence
      const read = spans
        .filter((sp) => sp.start < i + word.length && sp.end > i)
        .map((sp) => sp.reading)
        .join('')
      if (read.includes(reading)) return `${word}(${reading})`
    }
  }
  return undefined
}

const isValidExample = (ex) =>
  ex &&
  typeof ex === 'object' &&
  typeof ex.char === 'string' &&
  typeof ex.targetReading === 'string' &&
  Array.isArray(ex.segments) &&
  ex.segments.every((s) => s && typeof s.t === 'string' && (s.r === undefined || typeof s.r === 'string'))

/**
 * @param {{master: {char:string, grade:number, strokeCount:number, readings:string[]}[], grade: number, examples: any[]}} input
 *   master = the full 1,026 list; examples = the sentences of `grade`
 * @returns {{errors: {id:string, rule:string, detail:string}[], reviews: {id:string, rule:string, detail:string}[]}}
 */
export function checkData({ master, grade, examples, exclude = {}, otherExamples = [] }) {
  const errors = []
  const reviews = []
  const err = (id, rule, detail) => errors.push({ id, rule, detail })
  const rev = (id, rule, detail) => reviews.push({ id, rule, detail })
  const byChar = new Map(master.map((k) => [k.char, k]))
  const seen = new Set()
  const excluded = (char) => new Set(exclude[char] ?? [])

  // quiz-exclude.json: every excluded reading must exist in the master
  for (const [char, list] of Object.entries(exclude)) {
    const k = byChar.get(char)
    if (k && k.grade !== grade) continue // reported when that grade is checked
    for (const r of list) {
      if (!k || !k.readings.includes(r)) err(char, 'exclude-unknown-reading', `quiz-exclude の ${r} が master の ${char} にない`)
    }
  }

  const valid = []
  for (const ex of examples) {
    if (!isValidExample(ex)) {
      err(ex && typeof ex === 'object' && ex.id !== undefined ? String(ex.id) : '?', 'malformed', 'char / segments の形が不正')
      continue
    }
    valid.push(ex)
    const id = ex.id
    if (seen.has(id)) err(id, 'duplicate-id', `ID が重複している`)
    seen.add(id)

    const kanji = byChar.get(ex.char)
    if (!kanji || kanji.grade !== grade) {
      err(id, 'char-not-in-grade', `${ex.char} は ${grade} 年の漢字ではない`)
    }

    const target = targetOf(ex)
    if (!target) {
      err(id, 'target-segment', 'target の segment がちょうど1つで1字になっていない')
    } else {
      if (target.t !== ex.char) err(id, 'target-segment', `target ${target.t} が char ${ex.char} と違う`)
      if (target.r !== ex.targetReading) {
        err(id, 'target-reading-mismatch', `target.r=${target.r} と targetReading=${ex.targetReading} が違う`)
      }
      const formable = kanji ? kanji.readings.filter((r) => canFormReading(r, ex.targetReading, ex.okurigana, ex.allowSoundChange === true)) : []
      const ex0 = excluded(ex.char)
      if (formable.length && formable.every((r) => ex0.has(r))) {
        err(id, 'excluded-reading', `${ex.char} の ${formable.join('・')} は quiz-exclude に入っている読み`)
      } else if (kanji && !canForm(kanji, ex)) {
        const form = ex.okurigana ? `${ex.targetReading}+${ex.okurigana}` : ex.targetReading
        const soundHint = ex.allowSoundChange ? '' : '（音の変化なら allowSoundChange: true）'
        err(id, 'reading-not-in-kanji', `${ex.char} の読み ${kanji.readings.join('・')} から ${form} が作れない${soundHint}`)
      }
      // the sentence should show the dictionary form: a child who reads "生きて" as いき may meet いきる as a distractor
      const dotted = formable.filter((r) => r.includes('.'))
      if (dotted.length && !dotted.some((r) => r.slice(r.indexOf('.') + 1) === (ex.okurigana ?? ''))) {
        const dicts = [...new Set(dotted.map((r) => r.slice(r.indexOf('.') + 1)))].join('・')
        rev(id, 'okurigana-not-dictionary', `okurigana "${ex.okurigana ?? ''}" が master の "${dicts}" と違う（辞書形にする）`)
      }
      if (ex.okurigana) {
        const idx = ex.segments.findIndex((s) => s.target)
        const after = ex.segments.slice(idx + 1).map((s) => s.t).join('')
        if (!after.startsWith(ex.okurigana)) {
          err(id, 'okurigana-mismatch', `target の後ろの文字 "${after}" が okurigana "${ex.okurigana}" で始まらない`)
        }
      }
      const word = jukujikunHit(ex)
      if (word) err(id, 'jukujikun', `熟字訓: ${word}`)
    }

    const above = new Set()
    for (const s of ex.segments) {
      if (hasKanji(s.t) && !s.r) err(id, 'missing-ruby', `${s.t} に r がない`)
      if (!s.target && chars(s.t).includes(ex.char)) {
        err(id, 'same-char-elsewhere', `target 以外に ${ex.char} が出ている`)
      }
      for (const c of chars(s.t)) {
        if (!HAN.test(c)) continue
        const k = byChar.get(c)
        if (!k) err(id, 'unknown-kanji', `${c} は小学校の漢字表にない`)
        else if (k.grade > grade) above.add(c)
      }
    }
    if (above.size >= 3) rev(id, 'upper-grade-kanji', `上の学年の漢字 ${above.size} 字: ${[...above].join('')}`)

    const len = chars(sentenceText(ex)).length
    if (len > 20) rev(id, 'too-long', `${len} 文字`)

    if (target && kanji) {
      const homo = master.filter(
        (o) =>
          o.char !== ex.char &&
          o.grade <= grade &&
          o.readings.some((r) => canFormReading(r, ex.targetReading, ex.okurigana, ex.allowSoundChange === true)),
      )
      if (homo.length) rev(id, 'homophone', `同音: ${homo.map((o) => o.char).join('/')}`)
    }
  }

  // duplicate sentences: against the same grade and every other grade's file (ERROR);
  // the same multi-kanji compound used for two different target kanji (REVIEW)
  const plain = (ex) => ex.segments.map((s) => s.t).join('').replace(/\s/g, '')
  const compoundOf = (ex) => {
    const idx = ex.segments.findIndex((s) => s.target)
    if (idx < 0) return undefined
    const isK = (s) => s.r !== undefined && hasKanji(s.t)
    let a = idx
    let b = idx
    while (a > 0 && isK(ex.segments[a - 1])) a--
    while (b < ex.segments.length - 1 && isK(ex.segments[b + 1])) b++
    return b > a ? ex.segments.slice(a, b + 1).map((s) => s.t).join('') : undefined
  }
  const usable = (e) => isValidExample(e) && Array.isArray(e.segments)
  const others = (otherExamples ?? []).filter(usable)
  const firstSeen = new Map()
  const byText = new Map()
  for (const ex of others) {
    const t = plain(ex)
    if (!byText.has(t)) byText.set(t, ex.id)
  }
  for (const ex of valid) {
    const t = plain(ex)
    const prev = firstSeen.get(t) ?? byText.get(t)
    if (prev !== undefined) err(ex.id, 'duplicate-sentence', `${prev} と同じ文: ${t}`)
    else firstSeen.set(t, ex.id)
    const c = compoundOf(ex)
    if (c) {
      const clash = [...valid, ...others].find((o) => o !== ex && o.char !== ex.char && compoundOf(o) === c)
      if (clash) rev(ex.id, 'near-duplicate', `${c} を ${clash.id} (${clash.char}) とも使っている`)
    }
  }

  // every elementary reading of every kanji of this grade needs at least one example
  for (const k of master.filter((m) => m.grade === grade)) {
    const mine = valid.filter((e) => e.char === k.char)
    const skip = excluded(k.char)
    const missing = k.readings.filter(
      (r) => !skip.has(r) && !mine.some((e) => canFormReading(r, e.targetReading, e.okurigana, e.allowSoundChange === true)),
    )
    if (missing.length) err(k.char, 'reading-uncovered', `例文のない読み: ${missing.join('・')}`)
  }

  return { errors, reviews }
}

export function formatReport({ errors, reviews }) {
  const lines = [
    ...errors.map((e) => `ERROR ${e.id} ${e.rule}: ${e.detail}`),
    ...reviews.map((e) => `REVIEW ${e.id} ${e.rule}: ${e.detail}`),
  ]
  lines.push(`${errors.length} error(s), ${reviews.length} review item(s)`)
  return lines.join('\n')
}
