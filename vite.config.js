import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  // relative asset paths, so the build works under /dead-air/ on GitHub Pages
  base: './',
  plugins: [vue()],
})
