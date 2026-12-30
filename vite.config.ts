import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  publicDir: 'assets',
  // Keep small KaTeX fonts on the same origin under the production CSP.
  build: { assetsInlineLimit: 0 },
  plugins: [react()],
  server: {
    proxy: { '/api': 'http://127.0.0.1:8080' },
    fs: {
      deny: [
        '.env', '.env.*', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml',
        '**/.git/**', '**/.runtime/**', '**/ai-engine/**', '**/netlify/functions/**',
      ],
    },
  },
})
