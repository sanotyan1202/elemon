import type { RawManifest } from './generate-art.mjs'

export type BgKind = 'map' | 'battle' | 'title'
export type BgConfig = {
  areas: Record<string, { name: string; scene: string; map: string; battle: string }>
  title: string
}
export type BgJob = { id: string; kind: BgKind; area: string | null; target: string }
export type BgOptions = { only: string[] | null; dryRun: boolean; model: string; quality: string; concurrency: number; help: boolean }

export const KINDS: Record<BgKind, { request: string; width: number; height: number; maxBytes: number }>
export function bgRel(id: string): string
export function parseArgs(argv: string[], env?: Record<string, string | undefined>): BgOptions
export function validateConfig(config: unknown): BgConfig
export function allJobs(config: BgConfig): BgJob[]
export function planJobs(config: BgConfig, opts: { exists: (rel: string) => boolean; only?: string[] | null }): { jobs: BgJob[]; skipped: BgJob[] }
export function buildPrompt(job: BgJob, config: BgConfig): string
export function applyBackgrounds(manifest: RawManifest, config: BgConfig, exists: (rel: string) => boolean): RawManifest
export function processBackground(input: Uint8Array, kind: BgKind): Promise<Buffer>
export function main(argv?: string[], env?: Record<string, string | undefined>): Promise<number>
