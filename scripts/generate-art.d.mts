export type Kind = 'starter' | 'enemy' | 'boss'
export type RawCreature = {
  id: string
  name: string
  kind: Kind | string
  grade?: number
  variantOf?: string
  /** みんなの レア（どの子でも 会える） */
  rare?: boolean
  exclusiveTo?: string
  rareGrades?: number[]
  forms: string[]
  /** しんかする レベル（forms の数 - 1 こ） */
  evolveAt?: number[]
  /** Lv.1 の こうげき・たいりょく */
  stats?: { atk: number; hp: number }
  description?: string
  /** しんかで なにが かわったか（forms の数 - 1 こ） */
  evolveNotes?: string[]
  /** しんかした すがたの なまえ（forms の数 - 1 こ） */
  formNames?: string[]
}
export type RawArea = { name: string; mapBg: string; battleBg: string }
export type RawManifest = {
  creatures: RawCreature[]
  fallbackEnemy: { file: string; name: string }
  areas?: Record<string, RawArea>
  titleBg?: string
  [key: string]: unknown
}
export type Options = {
  only: string[] | null
  forms: number[] | null
  limit: number
  dryRun: boolean
  model: string
  quality: string
  concurrency: number
  fromPrev: boolean
  help: boolean
}
export type Job = {
  id: string
  name: string
  kind: string
  grade?: number
  rare?: boolean
  exclusiveTo?: string
  form: number
  total: number
  target: string
  mode: 'copy' | 'base' | 'evolve' | 'from-prev'
  /** from-prev: もとにする ひとつ前の form（public/art/ からの相対パス） */
  prev?: string
  /** from-prev: その しんかで くわえる 変化 */
  change?: string
}
export type Skipped = Omit<Job, 'mode'> & { reason: 'exists' | 'no-base' | 'limit' }
export type Evolutions = Record<string, { redo?: number[]; notes?: string[]; changes?: string[] } | string>
export type PromptCreature = { name: string; kind: string; grade?: number; rare?: boolean; exclusiveTo?: string }

export const EDITS_URL: string
export const DEFAULT_MODEL: string
export const DEFAULT_QUALITY: string
export const QUALITIES: string[]
export const REQUEST_SIZE: string
export const OUT_W: number
export const OUT_H: number
export const MARGIN: number
export const WARN_BYTES: number
export const STYLE_ID: string

export const STYLE_REFS: number
export function formCount(c: { forms: string[] }): number
export function targetRel(id: string, form: number): string
export function facingOf(kind: string): 'LEFT' | 'RIGHT'
export function parseArgs(argv: string[], env?: Record<string, string | undefined>): Options
export function planJobs(
  manifest: RawManifest,
  opts: { exists: (rel: string) => boolean; only?: string[] | null; forms?: number[] | null; limit?: number },
): { jobs: Job[]; skipped: Skipped[]; apiCount: number }
export function buildBasePrompt(c: PromptCreature, description: string, total: number): string
export function planFromPrev(
  manifest: RawManifest,
  evolutions: Evolutions,
  opts?: { only?: string[] | null; forms?: number[] | null; limit?: number },
): { jobs: Job[]; skipped: Skipped[]; apiCount: number }
export function buildFromPrevPrompt(c: PromptCreature, description: string, form: number, total: number, change: string): string
export function buildEvolvePrompt(c: PromptCreature, description: string, form: number, total: number): string
export function jobInputs(job: Job, refs: string[], generatedPath: (rel: string) => string): string[]
export function promptFor(job: Job, description: string): string | null
export function formatManifest(m: RawManifest): string
export function updateManifestForm(m: RawManifest, id: string, form: number, rel: string): RawManifest
export function isTransient(err: { status?: number }): boolean
export function withRetry<T>(
  fn: () => Promise<T>,
  opts?: { retries?: number; sleep?: (ms: number) => Promise<void>; log?: (msg: string) => void },
): Promise<T>
export function callImageEdit(args: {
  apiKey: string
  model: string
  quality: string
  prompt: string
  images: { data: Uint8Array; name: string; mime: string }[]
  size?: string
  background?: 'transparent' | 'opaque' | 'auto'
  fetchImpl?: (url: string, init: { method: string; headers: Record<string, string>; body: FormData }) => Promise<{
    ok: boolean
    status: number
    text: () => Promise<string>
    headers?: { get: (name: string) => string | null }
  }>
}): Promise<{ png: Buffer; usage: Record<string, number> | null }>
export const STAGE_SCALES: Record<number, number[]>
export function stageScale(form: number, total: number): number
export function processImage(input: Uint8Array, scale?: number): Promise<Buffer>
export function findStyleRefs(dir?: string): { refs: string[]; missing: string[] }
export function main(argv?: string[], env?: Record<string, string | undefined>): Promise<number>
