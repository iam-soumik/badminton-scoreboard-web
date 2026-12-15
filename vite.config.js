import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { offlineShellPlugin } from './offlineShellPlugin.mjs'
import { buildVersionPlugin } from './buildVersion.mjs'
import process from 'node:process'

export default defineConfig(({ mode }) => ({
  plugins: [react(), buildVersionPlugin(loadEnv(mode, process.cwd(), 'VITE_')), offlineShellPlugin()],
}))
