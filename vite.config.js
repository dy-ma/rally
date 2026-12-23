import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { youtubeHandler } from './youtube-server.js'

export default defineConfig({
  plugins: [
    viteSingleFile(),
    {
      name: 'rally-youtube',
      configureServer(server) {
        server.middlewares.use(youtubeHandler())
      }
    }
  ]
})
