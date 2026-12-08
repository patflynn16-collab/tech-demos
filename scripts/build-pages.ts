#!/usr/bin/env bun
/**
 * Builds every app under apps/* that has a `build` script into one static
 * site for Cloudflare Pages:
 *
 *   dist-pages/
 *     index.html   – landing page linking every demo
 *     <slug>/      – each app, built with Vite base /<slug>/
 *
 * Each app is installed and built from its own directory, so its bunfig.toml
 * (minimumReleaseAge) is respected. Apps are built with VITE_DEMO_STATIC=1 so
 * they can swap server-backed features for in-browser equivalents or notes.
 *
 * New apps are picked up automatically: any apps/<slug>/package.json with a
 * `build` script gets built and listed, using its `description` field for the
 * one-line blurb on the landing page.
 *
 * Usage: bun run scripts/build-pages.ts
 */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const appsDir = join(root, 'apps')
const outDir = join(root, 'dist-pages')

interface AppInfo {
  slug: string
  description: string
}

function run(cmd: string[], cwd: string, env: Record<string, string> = {}): void {
  console.log(`\n$ ${cmd.join(' ')}  (in ${cwd})`)
  const proc = Bun.spawnSync(cmd, {
    cwd,
    env: { ...process.env, ...env },
    stdout: 'inherit',
    stderr: 'inherit',
  })
  if (proc.exitCode !== 0) {
    throw new Error(`Command failed (exit ${proc.exitCode}): ${cmd.join(' ')} in ${cwd}`)
  }
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function indexHtml(apps: AppInfo[]): string {
  const cards = apps
    .map(
      (app) => `      <a class="card" href="/${app.slug}/">
        <h2>${escapeHtml(app.slug)}</h2>
        <p>${escapeHtml(app.description)}</p>
      </a>`,
    )
    .join('\n')

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>tech-demos</title>
    <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Crect width='16' height='16' rx='3' fill='%2318181b'/%3E%3Ctext x='8' y='12' font-size='10' text-anchor='middle' fill='%23fafafa' font-family='monospace'%3E%E2%96%B6%3C/text%3E%3C/svg%3E" />
    <style>
      :root { color-scheme: dark; }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        min-height: 100vh;
        background: #09090b;
        color: #fafafa;
        font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
        display: flex;
        justify-content: center;
      }
      main { width: 100%; max-width: 44rem; padding: 4rem 1.5rem; }
      h1 { font-size: 1.5rem; letter-spacing: -0.02em; margin: 0 0 0.25rem; }
      .sub { color: #a1a1aa; font-size: 0.875rem; margin: 0 0 2rem; }
      .grid { display: grid; gap: 0.75rem; }
      .card {
        display: block;
        border: 1px solid #27272a;
        border-radius: 0.75rem;
        padding: 1rem 1.25rem;
        text-decoration: none;
        color: inherit;
        transition: border-color 0.15s ease, background 0.15s ease;
      }
      .card:hover { border-color: #52525b; background: #18181b; }
      .card h2 { font-size: 0.95rem; margin: 0 0 0.25rem; font-family: ui-monospace, monospace; }
      .card p { color: #a1a1aa; font-size: 0.85rem; margin: 0; line-height: 1.4; }
      footer { margin-top: 2.5rem; color: #52525b; font-size: 0.75rem; }
      footer a { color: #71717a; }
    </style>
  </head>
  <body>
    <main>
      <h1>tech-demos</h1>
      <p class="sub">Daily tech demos from X bookmarks — hosted static builds. Server-backed features run locally with <code>bun run dev</code>.</p>
      <div class="grid">
${cards}
      </div>
      <footer>Built from <a href="https://github.com/patflynn16-collab/tech-demos">patflynn16-collab/tech-demos</a>.</footer>
    </main>
  </body>
</html>
`
}

const apps: AppInfo[] = []
for (const slug of readdirSync(appsDir).sort()) {
  const appDir = join(appsDir, slug)
  const pkgPath = join(appDir, 'package.json')
  if (!statSync(appDir).isDirectory() || !existsSync(pkgPath)) continue
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as {
    description?: string
    scripts?: Record<string, string>
  }
  if (!pkg.scripts?.build) {
    console.log(`Skipping ${slug}: no build script`)
    continue
  }
  apps.push({ slug, description: pkg.description ?? '' })
}

if (apps.length === 0) {
  throw new Error('No buildable apps found under apps/*')
}

rmSync(outDir, { recursive: true, force: true })
mkdirSync(outDir, { recursive: true })

for (const app of apps) {
  const appDir = join(appsDir, app.slug)
  console.log(`\n=== Building ${app.slug} ===`)
  // bun install from the app dir picks up the app's own bunfig.toml.
  run(['bun', 'install', '--frozen-lockfile'], appDir)
  // Extra args after `--` land on the final command of the build script
  // (vite build), overriding the base path for sub-path hosting.
  run(['bun', 'run', 'build', '--', `--base=/${app.slug}/`], appDir, {
    VITE_DEMO_STATIC: '1',
  })
  const dist = join(appDir, 'dist')
  if (!existsSync(join(dist, 'index.html'))) {
    throw new Error(`${app.slug}: build produced no dist/index.html`)
  }
  cpSync(dist, join(outDir, app.slug), { recursive: true })
}

await Bun.write(join(outDir, 'index.html'), indexHtml(apps))

console.log(`\nAssembled ${apps.length} app(s) into ${outDir}:`)
for (const app of apps) console.log(`  /${app.slug}/`)
