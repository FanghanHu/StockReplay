import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  // GitHub Pages serves the site from /StockReplay/, so asset URLs must be
  // prefixed with the repo name.
  base: '/StockReplay/',
  plugins: [vue()],
})
