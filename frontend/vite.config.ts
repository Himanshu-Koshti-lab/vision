import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// In dev, the Express server runs on :8100 and Vite proxies /api to it.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5179,
    proxy: {
      '/api': { target: process.env.API_TARGET ?? 'http://localhost:8100', changeOrigin: true },
    },
  },
})
