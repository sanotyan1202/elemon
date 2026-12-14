import type { Example, Grade, GradeData, GradeMap, KanjiEntry, Segment } from './types'

const fail = (msg: string): never => {
  throw new Error(`Invalid grade data: ${msg}`)
}

const isGrade = (v: unknown): v is Grade => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 6

const HAN = /\p{Script=Han}|々/u

function parseSegment(v: any, where: string): Segment {
  if (!v || typeof v.t !== 'string') fail(`${where}: segment.t must be a string`)
  if (v.r !== undefined && typeof v.r !== 'string') fail(`${where}: segment.r must be a string`)
  if (v.target !== undefined && v.target !== true) fail(`${where}: segment.target must be true`)
  if (HAN.test(v.t) && !v.r) fail(`${where}: segment "${v.t}" contains kanji and needs r`)
  return v as Segment
}

function parseExample(v: any): Example {
  if (!v || typeof v.id !== 'string') return fail('example.id must be a string')
  const where = `example ${v.id}`
  if (typeof v.char !== 'string' || [...v.char].length !== 1) fail(`${where}: char must be one character`)
  if (typeof v.targetReading !== 'string' || !v.targetReading) fail(`${where}: targetReading required`)
  if (!Array.isArray(v.segments)) fail(`${where}: segments must be an array`)
  const segments = v.segments.map((s: unknown) => parseSegment(s, where))
  const targets = segments.filter((s: Segment) => s.target)
  if (targets.length !== 1) fail(`${where}: exactly one target segment required`)
  const target = targets[0]
  if (target.t !== v.char) fail(`${where}: target t must equal char`)
  if (target.r !== v.targetReading) fail(`${where}: target r must equal targetReading`)
  return v as Example
}

function parseKanji(v: any): KanjiEntry {
  if (!v || typeof v.char !== 'string' || [...v.char].length !== 1) return fail('kanji.char must be one character')
  if (!isGrade(v.grade)) fail(`kanji ${v.char}: bad grade`)
  if (!Array.isArray(v.readings) || v.readings.some((r: unknown) => typeof r !== 'string')) {
    fail(`kanji ${v.char}: readings must be strings`)
  }
  if (v.extraReadings !== undefined && (!Array.isArray(v.extraReadings) || v.extraReadings.some((r: unknown) => typeof r !== 'string'))) {
    fail(`kanji ${v.char}: extraReadings must be strings`)
  }
  const all: string[] = [...v.readings, ...(v.extraReadings ?? [])]
  if (new Set(all).size !== all.length) fail(`kanji ${v.char}: duplicate reading (readings / extraReadings must not repeat or overlap)`)
  if (typeof v.strokeCount !== 'number' || v.strokeCount < 1) fail(`kanji ${v.char}: bad strokeCount`)
  return v as KanjiEntry
}

export function parseGradeData(json: unknown): GradeData {
  const v = json as any
  if (!v || typeof v !== 'object') return fail('not an object')
  if (!isGrade(v.grade)) fail('bad grade')
  if (!Array.isArray(v.kanji) || !Array.isArray(v.examples)) fail('kanji and examples must be arrays')
  const kanji = v.kanji.map(parseKanji)
  const examples: Example[] = v.examples.map(parseExample)
  const chars = new Set(kanji.map((k: KanjiEntry) => k.char))
  const ids = new Set<string>()
  for (const e of examples) {
    if (ids.has(e.id)) fail(`example ${e.id}: duplicate id`)
    ids.add(e.id)
    if (!chars.has(e.char)) fail(`example ${e.id}: char ${e.char} not in kanji`)
  }
  return { grade: v.grade, kanji, examples }
}

async function fetchJson(path: string): Promise<unknown> {
  const res = await fetch(path)
  if (!res.ok) throw new Error(`Failed to load ${path}: ${res.status}`)
  return res.json()
}

export async function loadGradeData(grade: Grade): Promise<GradeData> {
  return parseGradeData(await fetchJson(`./data/grade${grade}.json`))
}

export const ALL_GRADES: Grade[] = [1, 2, 3, 4, 5, 6]

/** データのある学年。grades.json が取れなければ全学年（学年ごとの読み込み失敗は各画面が扱う）。 */
export async function loadAvailableGrades(): Promise<Grade[]> {
  try {
    const json = (await fetchJson('./data/grades.json')) as { available?: unknown }
    return Array.isArray(json.available) ? json.available.filter(isGrade) : ALL_GRADES
  } catch {
    return ALL_GRADES
  }
}

export async function loadGradeMap(): Promise<GradeMap> {
  const json = (await fetchJson('./data/kanji-grades.json')) as Record<string, unknown>
  for (const [c, g] of Object.entries(json)) if (!isGrade(g)) fail(`grade map: bad grade for ${c}`)
  return json as GradeMap
}
