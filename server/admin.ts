import type pg from 'pg';
import { hashPassword } from './app.ts';
import { Work } from './db.ts';

/** Creates the first MOUNASABATI team account. Does nothing when a team account exists: a password changed in the site is never replaced. */
export async function firstAdmin(pool: pg.Pool, address: string, password: string, name = 'Équipe MOUNASABATI') {
  const email = address.trim().toLowerCase();
  if (password.length < 12) return 'Compte équipe non créé : ADMIN_PASSWORD doit avoir 12 caractères au moins.';
  const work = new Work(pool, true), db = work.repo('system');
  let ok = false;
  try {
    if (await db.count('users', { role: 'admin' })) { ok = true; return 'Compte équipe déjà en place.'; }
    if (await db.find('users', { email })) { ok = true; return 'Compte équipe non créé : cette adresse est celle d’un prestataire.'; }
    await db.insert('users', { email, name, password_hash: await hashPassword(password), role: 'admin', created_at: new Date().toISOString() });
    ok = true;
    return 'Compte équipe créé.';
  } finally { await work.end(ok); }
}
