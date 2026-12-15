import type { Plugin } from 'vite'
import type { RuntimeCaching } from 'workbox-build'

export const ART_CACHE: string
export function allArt(manifest: unknown): string[]
export function precachedArt(manifest: unknown): string[]
export function lazyArt(manifest: unknown): string[]
export function contentHash(buf: Uint8Array): string
export function artVersions(manifest: unknown, artDir: string): Record<string, string>
export function versionedManifest(manifest: unknown, artDir: string): Record<string, unknown>
export function artVersionsPlugin(opts?: { publicDir?: string }): Plugin
export function pwaArtConfig(manifest: unknown): {
  ignoreURLParametersMatching: RegExp[]
  globIgnores: string[]
  runtimeCaching: RuntimeCaching[]
}
