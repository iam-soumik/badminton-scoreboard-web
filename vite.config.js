import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { offlineShellPlugin } from './offlineShellPlugin.mjs'

export default defineConfig({
  plugins: [react(), offlineShellPlugin()],
})
