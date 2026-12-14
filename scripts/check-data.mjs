// Mechanical gate for the example sentences.
//   node scripts/check-data.mjs [grade]
// Prints `ERROR <id> <rule>: <detail>` (must fix) and `REVIEW <id> <rule>: <detail>` (for the reviewer),
// then a summary line. Exit code 1 if there is any ERROR.
import { pathToFileURL } from 'node:url'
import { checkData, formatReport } from './lib/check.mjs'
import { availableGrades, hasExamples, loadExamples, loadExclude, loadMaster, loadOtherExamples, parseGradeArg } from './lib/io.mjs'

export function main(argv) {
  const grade = parseGradeArg(argv[0])
  const grades = grade === undefined ? availableGrades() : [grade]
  if (grade !== undefined && !hasExamples(grade)) {
    console.error(`data/source/examples/grade${grade}.json がない`)
    return 1
  }
  if (grades.length === 0) {
    console.log('例文ファイルがまだない（data/source/examples/grade{n}.json）')
    return 0
  }
  const master = loadMaster()
  const exclude = loadExclude()
  let failed = false
  for (const g of grades) {
    console.log(`== grade ${g}`)
    const result = checkData({ master, grade: g, examples: loadExamples(g), exclude, otherExamples: loadOtherExamples(g) })
    console.log(formatReport(result))
    if (result.errors.length) failed = true
  }
  return failed ? 1 : 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = main(process.argv.slice(2))
  } catch (e) {
    console.error(e.message)
    process.exitCode = 1
  }
}
