import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { djangoApiFallbackPlugin } from './devApiMiddleware.js'

// https://vite.dev/config/
export default defineConfig({
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
  },
  plugins: [react(), djangoApiFallbackPlugin()],
})
