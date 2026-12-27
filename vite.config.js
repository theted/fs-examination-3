import { defineConfig, loadEnv } from 'vite'

/**
 * Only load what this site itself serves: no scripts, frames or plugins from
 * elsewhere, whatever ends up in the page. The one exception is the image that
 * counts a visit (src/js/visits.js). Added to the build only, because
 * the dev server needs inline scripts.
 * @param {string} [chatHost] - WebSocket server of the chat, if there is one
 */
const contentSecurityPolicy = (chatHost) => ({
  name: 'content-security-policy',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content: [
          "default-src 'none'",
          "script-src 'self'",
          "style-src 'self'",
          "font-src 'self' data:",
          "img-src 'self' data: blob: https://visits.sundbergsolutions.se",
          `connect-src ${chatHost ? new URL(chatHost).origin : "'none'"}`,
          "base-uri 'none'",
          "form-action 'none'"
        ].join('; ')
      },
      injectTo: 'head-prepend'
    }
  ]
})

export default defineConfig(({ mode }) => ({
  // index.html lives in src/; static assets (images, favicon) in src/public/
  root: 'src',
  plugins: [contentSecurityPolicy(loadEnv(mode, 'src').VITE_CHAT_HOST)],
  build: {
    outDir: '../dist',
    emptyOutDir: true
  },
  // Node >= 17 may resolve "localhost" to ::1 only, which some browsers
  // won't connect to. `npm run dev -- --host` exposes it on the LAN instead.
  server: {
    host: '127.0.0.1',
    port: 4000
  },
  preview: {
    host: '127.0.0.1',
    port: 4000
  }
}))
