// Publish dist/ to the gh-pages branch of origin (GitHub Pages).
//   npm run deploy   (= npm run build && node scripts/deploy-pages.mjs)
// The branch holds only the built files; its history is replaced on every deploy.
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: 'inherit' })
const out = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8' }).trim()

if (!existsSync('dist/index.html')) throw new Error('dist/ がない。先に npm run build')
const remote = out('git', ['remote', 'get-url', 'origin'])
const rev = out('git', ['rev-parse', '--short', 'HEAD'])

const dir = mkdtempSync(join(tmpdir(), 'kanzy-pages-'))
try {
  cpSync('dist', dir, { recursive: true })
  // Jekyll を通さず、そのまま配信する
  writeFileSync(join(dir, '.nojekyll'), '')
  run('git', ['init', '-q', '-b', 'gh-pages'], dir)
  run('git', ['add', '-A'], dir)
  run('git', ['commit', '-q', '-m', `deploy ${rev}`], dir)
  run('git', ['push', '-q', '--force', remote, 'gh-pages'], dir)
  console.log(`deployed ${rev} to gh-pages`)
} finally {
  rmSync(dir, { recursive: true, force: true })
}
