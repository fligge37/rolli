import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type ViteDevServer } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import { path, workoutApi } from './server/api.ts'

function localApi(server: Pick<ViteDevServer, 'middlewares' | 'config'>) {
  const { root, mode } = server.config
  const api = workoutApi(loadEnv(mode, root, 'OPENAI_API_KEY').OPENAI_API_KEY)
  server.middlewares.use((req, res, next) => {
    if (req.url !== path) return next()
    // Auch mit vite --host bleibt die kostenpflichtige API lokal.
    const localHost = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host ?? '')
    if (!localHost || !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '')) {
      res.writeHead(403).end()
      return
    }
    void api(req, res)
  })
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    { name: 'rolli-api', configureServer: localApi, configurePreviewServer: localApi },
  ],
})
