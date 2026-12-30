// Creates or updates a MOUNASABATI team account. Usage: ADMIN_EMAIL=… ADMIN_NAME=… ADMIN_PASSWORD=… npm run admin
import { existsSync } from 'node:fs';
import { hashPassword } from './app.ts';
import { migrate, openPool, Work } from './db.ts';

if (existsSync('.env')) process.loadEnvFile('.env');
const { DATABASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME = 'Équipe MOUNASABATI' } = process.env;
if (!DATABASE_URL || !ADMIN_EMAIL || !ADMIN_PASSWORD || ADMIN_PASSWORD.length < 12) { console.error('Donnez ADMIN_EMAIL et ADMIN_PASSWORD (12 caractères au moins), et DATABASE_URL.'); process.exit(1); }
const pool = openPool(DATABASE_URL);
await migrate(pool, new URL('../server/schema.sql', import.meta.url).pathname);
const work = new Work(pool, true), db = work.repo('system'), email = ADMIN_EMAIL.trim().toLowerCase();
const old = await db.find('users', { email });
if (old && old.role !== 'admin') { console.error('Cette adresse est déjà celle d’un prestataire.'); process.exit(1); }
const password_hash = await hashPassword(ADMIN_PASSWORD);
if (old) await db.update('users', old.id, { password_hash, name: ADMIN_NAME }); else await db.insert('users', { email, name: ADMIN_NAME, password_hash, role: 'admin', created_at: new Date().toISOString() });
await work.end(true);
await pool.end();
console.log('Compte équipe prêt.');
