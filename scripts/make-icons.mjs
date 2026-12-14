// One-off: rasterize public/favicon.svg to the PWA icons. Run: node scripts/make-icons.mjs
import { mkdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const svg = await readFile(fileURLToPath(new URL('../public/favicon.svg', import.meta.url)))
const outDir = fileURLToPath(new URL('../public/icons/', import.meta.url))
await mkdir(outDir, { recursive: true })
for (const size of [192, 512]) {
  await sharp(svg).resize(size, size).png().toFile(`${outDir}icon-${size}.png`)
}
