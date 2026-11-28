import { mkdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import console from 'node:console'
import { resolve } from 'node:path'
import process from 'node:process'
import { URL } from 'node:url'

// Execute against `npm run preview`; each navigation uses Lighthouse's default
// fresh Chrome profile and the application's normal MSW configuration.
const baseUrl = process.env.LIGHTHOUSE_BASE_URL ?? 'http://127.0.0.1:4173'
const outputDir = resolve('lighthouse-reports')
mkdirSync(outputDir, { recursive: true })

for (const [page, path] of [['detalhe', '/nft/1'], ['inicio', '/']]) {
  for (const profile of ['mobile', 'desktop']) {
    for (let run = 1; run <= 3; run++) {
      const name = `${page}-${profile}-${run}`
      console.log(`\nLighthouse: ${name}`)
      const args = [resolve('node_modules/lighthouse/cli/index.js'), new URL(path, baseUrl).href,
        '--output=json', '--output=html', `--output-path=${resolve(outputDir, name)}`,
        '--chrome-flags=--headless --disable-gpu --no-sandbox', '--only-categories=performance,accessibility,best-practices,seo', '--quiet']
      if (profile === 'desktop') args.push('--preset=desktop')
      const result = spawnSync(process.execPath, args, { stdio: 'inherit', env: process.env })
      if (result.status !== 0) process.exit(result.status ?? 1)
    }
  }
}
