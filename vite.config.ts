import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { aiServer } from './server/ai'

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  // Relative paths, so the same build works at any address (GitHub Pages, its /preview/<n>/ test copies, local).
  base: './',
  plugins: [react(), tailwindcss(), aiServer(loadEnv(mode, process.cwd(), ''))],
}))
