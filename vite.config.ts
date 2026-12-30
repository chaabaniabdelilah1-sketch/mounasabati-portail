import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const demoPage = { name: 'demo-page', transformIndexHtml: () => [{ tag: 'meta', attrs: { name: 'claude:search', content: 'Provider portal for MOUNASABATI, a Moroccan wedding and events marketplace, shown with fictional demo data. A vendor manages a business profile, services, packages, gallery, quote requests, calendar, statistics and subscription. Burgundy, gold and ivory dashboard in French, Arabic and English; also called espace prestataire, vendor dashboard or seller back office.' }, injectTo: 'head' as const }] };
/** On Shopify there is no disk: the page built just before is placed inside the server file. */
const pageInside = { name: 'page-inside', resolveId: (id: string) => (id === 'virtual:page' ? '\0page' : null), load: (id: string) => (id === '\0page' ? `export default ${JSON.stringify(readFileSync(at('dist/client/index.html'), 'utf8'))}` : null) };

// `vite build` makes the pages, then `vite build --ssr` makes the server file for Shopify. Shopify's deployment runs the same two steps and gives the address of the files in HYDROGEN_ASSET_BASE_URL.
// `--mode demo` makes the page that runs alone, with fictional data and no server.
export default defineConfig(({ mode, isSsrBuild }) => ({
  base: mode === 'demo' ? './' : (process.env.HYDROGEN_ASSET_BASE_URL ?? '/'),
  publicDir: at('web/public'),
  plugins: [react(), pageInside, ...(mode === 'demo' ? [demoPage] : [])],
  resolve: { alias: { '#transport': at(mode === 'demo' ? 'web/src/transport-demo.ts' : 'web/src/transport-http.ts') } },
  ssr: { target: 'webworker' as const, noExternal: true as const },
  build: isSsrBuild
    ? { outDir: at('dist/server'), copyPublicDir: false, target: 'es2022', rollupOptions: { input: at('server.ts'), output: { format: 'es' as const, entryFileNames: 'index.js', codeSplitting: false } } }
    : { outDir: at(mode === 'demo' ? 'dist/demo' : 'dist/client'), emptyOutDir: true, assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
  server: { proxy: { '/api': { target: 'http://127.0.0.1:3000', headers: { origin: process.env.APP_URL ?? 'http://127.0.0.1:3000' } }, '/fichiers': 'http://127.0.0.1:3000' } },
}));
