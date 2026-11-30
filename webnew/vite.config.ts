import path from 'node:path'
import { fileURLToPath } from 'node:url'

import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig, loadEnv } from 'vite'

const dirname = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, dirname, ['VITE_'])
  const serverUrl =
    env.VITE_SERVER_URL ||
    process.env.VITE_SERVER_URL ||
    'https://llm.immersivemath.cn'

  const proxy = Object.fromEntries(
    ['/api', '/v1', '/mj', '/pg'].map((prefix) => [
      prefix,
      { target: serverUrl, changeOrigin: true },
    ])
  )

  return {
    plugins: [vue(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(dirname, 'src'),
      },
    },
    server: {
      host: '0.0.0.0',
      port: 5173,
      proxy,
    },
    preview: {
      port: 5173,
      proxy,
    },
    build: {
      outDir: 'dist',
      chunkSizeWarningLimit: 1600,
      rollupOptions: {
        output: {
          manualChunks: {
            vendor: ['vue', 'vue-router', 'pinia'],
          },
        },
      },
    },
  }
})
