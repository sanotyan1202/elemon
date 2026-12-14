export function mergeAvailable(previous: number[], built: number[], exists?: (g: number) => boolean): number[]
export function buildGradeData(
  master: { char: string; grade: number; readings: string[]; strokeCount: number }[],
  grade: number,
  examples: unknown[],
  exclude?: Record<string, string[]>,
): { grade: number; kanji: { char: string; readings: string[]; extraReadings?: string[] }[]; examples: unknown[] }
export function buildGradeMap(master: { char: string; grade: number }[]): Record<string, number>
export function main(argv: string[]): number
