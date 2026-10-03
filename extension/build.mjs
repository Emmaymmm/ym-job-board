// Builds the unpacked extension into extension/dist:
//   panel/index.html (React side panel), offscreen/index.html (recorder), permission/index.html (one-time mic grant), content.js, bridge.js (IIFE content scripts),
//   background.js (service worker), manifest.json and icons.
import { cp, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { build } from 'vite'

const root = fileURLToPath(new URL('.', import.meta.url))
const out = resolve(root, 'dist')
await rm(out, { recursive: true, force: true })

const common = { configFile: false, logLevel: 'warn', define: { 'process.env.NODE_ENV': '"production"' } }

// Side panel page.
await build({
  ...common,
  root: resolve(root, 'src'),
  base: './',
  plugins: [react(), tailwindcss()],
  build: { outDir: out, emptyOutDir: false, rollupOptions: { input: { panel: resolve(root, 'src/panel/index.html'), offscreen: resolve(root, 'src/offscreen/index.html'), permission: resolve(root, 'src/permission/index.html') } } },
})

// Content scripts must be single classic scripts; the worker too (kept classic for simplicity).
for (const [name, entry] of [
  ['content', 'src/content/content.ts'],
  ['bridge', 'src/bridge/main.ts'],
  ['background', 'src/background/background.ts'],
]) {
  await build({
    ...common,
    build: { outDir: out, emptyOutDir: false, copyPublicDir: false, lib: { entry: resolve(root, entry), formats: ['iife'], name: `ym_${name}`, fileName: () => `${name}.js` } },
  })
}

await cp(resolve(root, 'manifest.json'), resolve(out, 'manifest.json'))
await cp(resolve(root, 'public/icons'), resolve(out, 'icons'), { recursive: true })
console.log(`Extension built → ${out}`)
