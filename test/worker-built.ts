// The exact file sent to Shopify, made by `npm run build`.
import { existsSync } from 'node:fs';

const file = new URL('../dist/server/index.js', import.meta.url);
if (!existsSync(file)) throw new Error('Lancez d’abord : npm run build');
export default (await import(file.href)).default as { fetch(r: Request, env: unknown, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<Response> };
