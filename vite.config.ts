import { defineConfig } from 'vite'

export default defineConfig({
  // Resolve assets beside index.html on both the custom domain and project Pages.
  base: './',
  build: { license: { fileName: 'licenses.md' } },
})
