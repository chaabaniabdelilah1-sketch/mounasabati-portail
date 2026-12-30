import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const demoPage = { name: 'demo-page', transformIndexHtml: () => [{ tag: 'meta', attrs: { name: 'claude:search', content: 'Provider portal for MOUNASABATI, a Moroccan wedding and events marketplace, shown with fictional demo data. A vendor manages a business profile, services, packages, gallery, quote requests, calendar, statistics and subscription. Burgundy, gold and ivory dashboard in French, Arabic and English; also called espace prestataire, vendor dashboard or seller back office.' }, injectTo: 'head' as const }] };
// `--mode demo` builds the page that runs alone, with fictional data and no server.
export default defineConfig(({ mode }) => ({
  root: at('.'),
  base: mode === 'demo' ? './' : '/',
  plugins: [react(), ...(mode === 'demo' ? [demoPage] : [])],
  resolve: { alias: { '#transport': at(mode === 'demo' ? 'src/transport-demo.ts' : 'src/transport-http.ts') } },
  build: { outDir: at(mode === 'demo' ? '../dist/demo' : '../dist/web'), emptyOutDir: true, assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
  server: { proxy: { '/api': { target: 'http://127.0.0.1:3000', headers: { origin: process.env.APP_URL ?? 'http://127.0.0.1:3000' } }, '/fichiers': 'http://127.0.0.1:3000' } },
}));
