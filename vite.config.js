import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = resolve(fileURLToPath(import.meta.url), '..')
const varsPath = resolve(__dirname, 'src/styles/variables.scss').replace(/\\/g, '/')

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src')
    }
  },
  server: {
    port: 5174,
    host: '127.0.0.1',
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true
      }
    }
  },
  // 入口：vite-entry.html（原型 index.html 保留给 serve.mjs 静态服务器，互不冲突）
  build: {
    rollupOptions: {
      input: resolve(__dirname, 'vite-entry.html')
    },
    outDir: 'dist',
    emptyOutDir: true
  },
  css: {
    preprocessorOptions: {
      scss: {
        // 全局注入 SCSS 变量，但跳过 index.scss（它自身已 @use variables.scss，避免 Dart Sass 3.0 命名空间重复加载报错）
        additionalData: (content, filename) => {
          const normalized = filename.replace(/\\/g, '/')
          if (normalized.endsWith('src/styles/index.scss')) return content
          return `@use "${varsPath}" as *;\n${content}`
        }
      }
    }
  }
})
