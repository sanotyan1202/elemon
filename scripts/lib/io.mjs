import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export const MASTER_PATH = 'data/source/kanji-master.json'
export const examplesPath = (grade) => join('data', 'source', 'examples', `grade${grade}.json`)

export const readJson = (path) => JSON.parse(readFileSync(path, 'utf8').replace(/^﻿/, ''))
export const loadMaster = () => readJson(MASTER_PATH)
export const hasExamples = (grade) => existsSync(examplesPath(grade))
export const loadExamples = (grade) => readJson(examplesPath(grade))
/** Examples of every grade except `grade` (for the cross-grade duplicate check). */
export const loadOtherExamples = (grade) =>
  [1, 2, 3, 4, 5, 6].filter((g) => g !== grade && hasExamples(g)).flatMap((g) => loadExamples(g))
export const EXCLUDE_PATH = 'data/source/quiz-exclude.json'
export const loadExclude = () => (existsSync(EXCLUDE_PATH) ? readJson(EXCLUDE_PATH) : {})
export const availableGrades = () => [1, 2, 3, 4, 5, 6].filter(hasExamples)

export function parseGradeArg(arg) {
  if (arg === undefined) return undefined
  const g = Number(arg)
  if (!Number.isInteger(g) || g < 1 || g > 6) throw new Error(`grade must be 1-6: ${arg}`)
  return g
}
