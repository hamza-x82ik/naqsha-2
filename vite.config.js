import { defineConfig } from 'vite';

// Added to the built page only (the dev server needs inline scripts for live reload).
// When another AI provider is added, its address must be added to connect-src.
const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' blob:",
  "connect-src 'self' https://generativelanguage.googleapis.com",
  "base-uri 'none'",
  "form-action 'self'"
].join('; ');

const securityPolicy = {
  name: 'naqsha-security-policy',
  apply: 'build',
  transformIndexHtml: () => [{
    tag: 'meta', injectTo: 'head-prepend',
    attrs: { 'http-equiv': 'Content-Security-Policy', content: CONTENT_SECURITY_POLICY }
  }]
};

export default defineConfig({
  plugins: [securityPolicy],
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,       // keep every asset a same-origin file
    chunkSizeWarningLimit: 800  // Three.js is one large chunk, loaded after the 2D plan is ready
  },
  test: { include: ['tests/unit/**/*.test.ts'] }
});
