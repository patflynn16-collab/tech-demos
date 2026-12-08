/**
 * One `bun run dev` starts both halves:
 *   - the Bun bridge server (server/index.ts) on :8787
 *   - the Vite dev server on :5173, proxying /api to the bridge
 */
const children = [
  Bun.spawn(['bun', 'run', '--watch', 'server/index.ts'], {
    stdout: 'inherit',
    stderr: 'inherit',
  }),
  Bun.spawn(['bunx', 'vite'], {
    stdout: 'inherit',
    stderr: 'inherit',
  }),
]

function shutdown() {
  for (const child of children) child.kill()
  process.exit(0)
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)

const results = await Promise.race(children.map((c) => c.exited))
console.error(`[desk] a dev process exited (code ${results}); shutting down.`)
shutdown()
