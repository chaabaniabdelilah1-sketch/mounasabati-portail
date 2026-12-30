// Puts the fictional demo accounts in a test database. Usage: DEMO_PASSWORD=… npm run node:demo-data. Never run it on the live site.
import { existsSync } from 'node:fs';
import { demoData, DEMO } from '../core/demo.ts';
import type { Table } from '../core/schema.ts';
import { hashPassword } from './passwords.ts';
import { migrate, openPool, Work } from './db.ts';

if (existsSync('.env')) process.loadEnvFile('.env');
const { DATABASE_URL, DEMO_PASSWORD } = process.env;
if (!DATABASE_URL || !DEMO_PASSWORD || DEMO_PASSWORD.length < 8) { console.error('Donnez DATABASE_URL et DEMO_PASSWORD (8 caractères au moins).'); process.exit(1); }
const pool = openPool(DATABASE_URL);
await migrate(pool, new URL('./schema.sql', import.meta.url).pathname);
const work = new Work(pool, true), db = work.repo('system');
if (await db.count('providers')) { console.error('Cette base contient déjà des prestataires : rien n’a été ajouté.'); process.exit(1); }
const hash = await hashPassword(DEMO_PASSWORD), data = demoData(new Date(), { provider: hash, admin: hash });
const order: Table[] = ['providers', 'users', 'subscriptions', 'services', 'packages', 'albums', 'media', 'clients', 'inquiries', 'messages', 'availability', 'invoices', 'notifications', 'documents', 'stats', 'activity'];
for (const table of order) for (const row of data[table]) await db.insert(table, row as never);
await work.end(true);
await pool.end();
console.log(`Démo prête : ${DEMO.provider} (prestataire) et ${DEMO.admin} (équipe).`);
