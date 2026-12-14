// Build the app's data from data/source.
//   node scripts/build-grades.mjs [grade]
// - public/data/grade{n}.json   master kanji of the grade + data/source/examples/grade{n}.json
//                               (only grades that have an examples file; all of them without an argument)
// - public/data/kanji-grades.json  char -> grade for ALL 1,026 kanji of the master
// - public/data/grades.json        { "available": [grades that have an examples file] }
// An examples file that fails check-data is not built.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { checkData, formatReport } from './lib/check.mjs'
import { availableGrades, hasExamples, loadExamples, loadMaster, parseGradeArg } from './lib/io.mjs'

const OUT = 'public/data'
const write = (name, value) => writeFileSync(`${OUT}/${name}`, `${JSON.stringify(value, null, 2)}\n`)

export function buildGradeData(master, grade, examples) {
  const kanji = master
    .filter((k) => k.grade === grade)
    .map(({ char, grade: g, readings, strokeCount }) => ({ char, grade: g, readings, strokeCount }))
  return { grade, kanji, examples }
}

export function buildGradeMap(master) {
  return Object.fromEntries(master.map((k) => [k.char, k.grade]))
}

/** grades.json `available`: grades whose public/data/grade{n}.json was really built (earlier builds + this run). */
export function mergeAvailable(previous, built) {
  return [...new Set([...previous, ...built])].filter((g) => Number.isInteger(g) && g >= 1 && g <= 6).sort((a, b) => a - b)
}

function previousAvailable() {
  try {
    const v = JSON.parse(readFileSync(`${OUT}/grades.json`, 'utf8')).available
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

export function main(argv) {
  const grade = parseGradeArg(argv[0])
  if (grade !== undefined && !hasExamples(grade)) {
    console.error(`data/source/examples/grade${grade}.json がない`)
    return 1
  }
  const master = loadMaster()
  mkdirSync(OUT, { recursive: true })
  const targets = grade === undefined ? availableGrades() : [grade]
  for (const g of targets) {
    const examples = loadExamples(g)
    const result = checkData({ master, grade: g, examples })
    if (result.errors.length) {
      console.error(formatReport(result))
      console.error(`grade ${g}: check-data にエラーがあるので作らない`)
      return 1
    }
    write(`grade${g}.json`, buildGradeData(master, g, examples))
    console.log(`wrote ${OUT}/grade${g}.json`)
  }
  write('kanji-grades.json', buildGradeMap(master))
  write('grades.json', { available: mergeAvailable(previousAvailable(), targets) })
  console.log(`wrote ${OUT}/kanji-grades.json (${master.length} kanji) and ${OUT}/grades.json`)
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = main(process.argv.slice(2))
  } catch (e) {
    console.error(e.message)
    process.exitCode = 1
  }
}
