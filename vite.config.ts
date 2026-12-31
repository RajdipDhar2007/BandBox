import { defineConfig } from 'vitest/config'
export default defineConfig({ test: { environment: 'happy-dom' }, base: './', build: { target: 'es2022', chunkSizeWarningLimit: 1500 }, server: { port: 5199, strictPort: true }, preview: { port: 5198, strictPort: true } })
