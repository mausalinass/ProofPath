import { BRAND_NAME } from './src/brand.js'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [{ name: 'product-brand', transformIndexHtml: (html: string) => html.replaceAll('%PRODUCT_NAME%', BRAND_NAME) }, react()],
  server: { proxy: { '/api': 'http://localhost:5001', '/health': 'http://localhost:5001' } },
  preview: { proxy: { '/api': 'http://localhost:5001', '/health': 'http://localhost:5001' } },
})
