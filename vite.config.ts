import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
const suite = (name: string, include: string[]) => ({ test: { name, include, env: { TEST_DB: name }, testTimeout: 30000, hookTimeout: 30000 } })
export default defineConfig({
  plugins: [react()], build: { chunkSizeWarningLimit: 1200 },
  // Every server test runs twice: with the file database and with the hosted one.
  test: { projects: [suite('file', ['tests/*.test.ts']), suite('turso', ['tests/api.test.ts', 'tests/hosting.test.ts'])] },
})
