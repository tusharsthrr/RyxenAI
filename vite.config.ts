import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  publicDir: 'assets',
  plugins: [react()],
  server: {
    proxy: { '/api': 'http://127.0.0.1:8080' },
    fs: {
      deny: [
        '.env', '.env.*', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml',
        '**/.git/**', '**/.runtime/**',
      ],
    },
  },
})
