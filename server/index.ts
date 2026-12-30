import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Ctx } from '../core/api.ts';
import { firstAdmin } from '../core/web.ts';
import { createApp, transaction } from './app.ts';
import { migrate, openPool } from './db.ts';
import { hashPassword } from './passwords.ts';

/** The project folder: this file runs from server/ or, once built, from dist/node/. */
const here = dirname(fileURLToPath(import.meta.url)), root = existsSync(join(here, 'schema.sql')) ? join(here, '..') : join(here, '../..');
if (existsSync(join(root, '.env'))) process.loadEnvFile(join(root, '.env'));
const env = process.env;
for (const name of ['DATABASE_URL', 'APP_URL']) if (!env[name]) { console.error(`Il manque ${name}. Voir .env.example.`); process.exit(1); }

const pool = openPool(env.DATABASE_URL!);
await migrate(pool, join(root, 'server/schema.sql'));
if (env.ADMIN_EMAIL && env.ADMIN_PASSWORD) console.log(await transaction(pool, true, async (w) => ({ ok: true, value: await firstAdmin({ repo: (s) => w.repo(s), now: () => new Date(), hash: hashPassword } as Ctx, env.ADMIN_EMAIL!, env.ADMIN_PASSWORD!, env.ADMIN_NAME) })));
if (!env.SMTP_URL) console.warn('SMTP_URL est vide : aucun email ne part (réponses aux clients, mot de passe oublié).');
const server = createApp({ pool, appUrl: env.APP_URL!, uploads: resolve(root, env.UPLOAD_DIR || 'uploads'), web: join(root, 'dist/client'), smtp: env.SMTP_URL, mailFrom: env.MAIL_FROM, storefronts: env.STOREFRONT_ORIGINS?.split(',').map((s) => s.trim()).filter(Boolean), trustProxy: env.TRUST_PROXY === 'cloudflare' ? 'cloudflare' : env.TRUST_PROXY === '1', storeUrl: env.STORE_URL });
const port = Number(env.PORT || 3000);
server.listen(port, () => console.log(`MOUNASABATI, espace prestataire : port ${port}`));
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => server.close(() => pool.end().then(() => process.exit(0))));
