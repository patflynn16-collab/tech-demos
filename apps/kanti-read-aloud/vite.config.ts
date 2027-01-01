import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// No `base` here: dev serves from `/`, and the repo's Pages build
// (scripts/build-pages.ts) overrides it with `--base=/kanti-read-aloud/`.
// kanti-tts embeds its engine + voice in the JS bundle (blob worker),
// so there is no separate .wasm asset to path-manage.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  server: {
    port: 5173,
  },
})
