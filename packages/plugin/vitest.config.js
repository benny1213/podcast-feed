import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  resolve: {
    alias: {
      '@deepseek-ai/dsh-tools': fileURLToPath(new URL('./tests/stubs/dsh-tools.js', import.meta.url)),
      '@deepseek-ai/dsh-credentials': fileURLToPath(new URL('./tests/stubs/dsh-credentials.js', import.meta.url)),
      '@deepseek-ai/dsh-storage-domain': fileURLToPath(new URL('./tests/stubs/dsh-storage-domain.js', import.meta.url)),
      '@deepseek-ai/schemastery': fileURLToPath(new URL('./tests/stubs/schemastery.js', import.meta.url)),
      undici: fileURLToPath(new URL('./tests/stubs/undici.js', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.spec.js'],
  },
})
