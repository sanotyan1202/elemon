export type StrokeOverride = { order?: number[]; alt?: number[][]; note: string }
export function extractPaths(svg: string): string[]
export function samplePath(d: string): [number, number][]
export function strokesFromSvg(
  svg: string,
  ch: string,
  override?: StrokeOverride,
): { d: string[]; pts: [number, number][][]; alt?: number[][] }
export function main(argv: string[]): void
