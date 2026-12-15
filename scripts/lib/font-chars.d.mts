export const FONT_WEIGHTS: number[]
export const SOURCE_FONT: (weight: number) => string
export const SUBSET_FONT: (weight: number) => string
export const SAFETY_CHARS: string
export function codeStrings(code: string, filename: string): string[]
export function collectChars(root?: string): string
export function fontCodePoints(path: string): Set<number>
