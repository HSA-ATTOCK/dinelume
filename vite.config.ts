import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
const suite = (name: string, include: string[]) => ({ test: { name, include, env: { TEST_DB: name }, testTimeout: 30000, hookTimeout: 30000 } })
export default defineConfig({
  plugins: [react()], build: { chunkSizeWarningLimit: 1200 },
  // Every server test runs twice: with the built-in database, and over the network the way Vercel reaches Supabase.
  test: { projects: [suite('local', ['tests/*.test.ts']), suite('hosted', ['tests/api.test.ts', 'tests/hosting.test.ts', 'tests/mail.test.ts', 'tests/business.test.ts', 'tests/smart.test.ts'])] },
})
