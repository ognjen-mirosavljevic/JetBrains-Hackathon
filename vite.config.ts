import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  build: {
    rolldownOptions: { input: { game: 'index.html', controller: 'controller.html' } },
  },
  server: {
    proxy: {
      '/socket.io': { target: `http://127.0.0.1:${process.env.PORT ?? 3000}`, ws: true },
    },
  },
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
})
