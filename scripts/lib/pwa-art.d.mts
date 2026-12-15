import type { RuntimeCaching } from 'workbox-build'

export const ART_CACHE: string
export function allArt(manifest: unknown): string[]
export function precachedArt(manifest: unknown): string[]
export function lazyArt(manifest: unknown): string[]
export function pwaArtConfig(manifest: unknown): { globIgnores: string[]; runtimeCaching: RuntimeCaching[] }
