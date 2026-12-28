import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  test: { environment: 'jsdom', env: { VITE_API_BASE_URL: 'http://localhost:5000/api/v1' } },
  server: {
    host: 'localhost',
    port: 5173,
    strictPort: true,
  },
})
