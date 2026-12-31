import { fileURLToPath } from 'node:url'
export default {
  build: { copyPublicDir: false }, resolve: { alias: { '@': fileURLToPath(new URL('../../src', import.meta.url)) } },
}
