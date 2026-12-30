// Runs the real server on a real PostgreSQL database. TEST_DATABASE_URL must point to a database made for tests: it is emptied.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { firstAdmin } from '../server/admin.ts';
import { createApp, hashPassword } from '../server/app.ts';
import { migrate, openPool, Work } from '../server/db.ts';
import { addDays, addMonth, dayOf, waNumber } from '../core/util.ts';

const url = process.env.TEST_DATABASE_URL ?? 'postgres://mn_test:mn_test@127.0.0.1:5432/mn_test';
if (!/test/.test(new URL(url).pathname)) throw new Error('TEST_DATABASE_URL must name a test database.');
const pool = openPool(url), schema = new URL('../server/schema.sql', import.meta.url).pathname;
const mails: { to: string; subject: string; text: string }[] = [];
let base = '', server: ReturnType<typeof createApp>;

class Browser {
  cookie = '';
  async send(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const raw = body instanceof Uint8Array;
    const r = await fetch(`${base}/api${path}`, { method, headers: { origin: base, cookie: this.cookie, ...(body && !raw ? { 'content-type': 'application/json' } : {}), ...headers }, body: body === undefined ? undefined : raw ? (body as any) : JSON.stringify(body) });
    const set = r.headers.get('set-cookie');
    if (set) this.cookie = set.split(';')[0];
    const type = r.headers.get('content-type') ?? '';
    return { status: r.status, headers: r.headers, data: type.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()) } as { status: number; headers: Headers; data: any };
  }
  async ok(method: string, path: string, body?: unknown) { const r = await this.send(method, path, body); assert.equal(r.status, 200, `${method} ${path}: ${JSON.stringify(r.data)}`); return r.data; }
}
const a = new Browser(), b = new Browser(), admin = new Browser(), guest = new Browser();
const png = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
const signup = (business: string, email: string, extra = {}) => ({ business, name: 'Test', email, password: 'motdepasse1', phone: '0612345678', category: 'Décoration et fleurs', city: 'Tanger', plan: 'starter', terms: true, ...extra });
const service = (title: string, extra = {}) => ({ title, category: 'Décoration et fleurs', description: 'Une description assez longue pour être envoyée.', price: 1500, price_type: 'from', ...extra });
const soon = addDays(dayOf(new Date()), 40);
const admins = async <T>(run: (db: ReturnType<Work['repo']>) => Promise<T>) => { const w = new Work(pool, true); const r = await run(w.repo('system')); await w.end(true); return r; };

before(async () => {
  await pool.query('drop schema public cascade; create schema public');
  await migrate(pool, schema);
  await migrate(pool, schema); // Running it twice must work.
  server = createApp({ pool, appUrl: 'http://127.0.0.1', uploads: mkdtempSync(join(tmpdir(), 'mn-')), web: '/nonexistent', storefronts: ['https://boutique.example'], mail: async (to, subject, text) => { mails.push({ to, subject, text }); return true; } });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as AddressInfo).port;
  server.close(); await new Promise((r) => setTimeout(r, 50));
  base = `http://127.0.0.1:${port}`;
  server = createApp({ pool, appUrl: base, uploads: mkdtempSync(join(tmpdir(), 'mn-')), web: '/nonexistent', storefronts: ['https://boutique.example'], mail: async (to, subject, text) => { mails.push({ to, subject, text }); return true; } });
  await new Promise<void>((r) => server.listen(port, '127.0.0.1', r));
  const password_hash = await hashPassword('motdepasse-equipe');
  await admins((db) => db.insert('users', { email: 'equipe@test.ma', name: 'Équipe', role: 'admin', password_hash, created_at: new Date().toISOString() }));
});
after(async () => { server.closeAllConnections(); server.close(); await pool.end(); });

let aId = '', bId = '', aService = '';
test('signup, wrong input, duplicate address, sign-in', async () => {
  const bad = await a.send('POST', '/auth/signup', signup('A', 'pas-une-adresse', { password: 'court', phone: '12' }));
  assert.equal(bad.status, 422);
  assert.deepEqual(Object.keys(bad.data.fields).sort(), ['email', 'password', 'phone']);
  assert.equal((await a.send('POST', '/auth/signup', signup('A', 'a@test.ma', { promo: 'FAUX' }))).data.fields.promo, 'Ce code n’existe pas.');
  await a.ok('POST', '/auth/signup', signup('Maison A', 'A@Test.ma', { promo: 'mounasabati1m' }));
  assert.match(a.cookie, /^mn=/);
  assert.equal((await guest.send('POST', '/auth/signup', signup('Autre', 'a@test.ma'))).data.fields.email, 'Un compte existe déjà avec cette adresse.');
  await b.ok('POST', '/auth/signup', signup('Maison B', 'b@test.ma', { plan: 'pro' }));
  aId = (await a.ok('GET', '/me')).provider.id; bId = (await b.ok('GET', '/me')).provider.id;
  assert.notEqual(aId, bId);
  assert.equal((await guest.send('POST', '/auth/login', { email: 'a@test.ma', password: 'mauvais-mdp' })).status, 401);
  assert.equal((await guest.send('POST', '/auth/login', { email: 'inconnu@test.ma', password: 'mauvais-mdp' })).status, 401);
  await admin.ok('POST', '/auth/login', { email: 'equipe@test.ma', password: 'motdepasse-equipe' });
});

test('roles: guest, provider and team only reach their own routes', async () => {
  for (const path of ['/me', '/services', '/inquiries', '/subscription']) assert.equal((await guest.send('GET', path)).status, 401);
  assert.equal((await a.send('GET', '/admin')).status, 403);
  assert.equal((await a.send('POST', `/admin/providers/${aId}`, { verification: 'verified' })).status, 403);
  assert.equal((await admin.send('GET', '/services')).status, 403);
});

test('changes from another site are refused; the store may only use public routes', async () => {
  assert.equal((await a.send('POST', '/services', service('X'), { origin: 'https://pirate.example' })).status, 403);
  assert.equal((await a.send('POST', '/services', service('X'), { origin: 'https://boutique.example' })).status, 403);
  const r = await fetch(`${base}/api/public/providers/maison-a`, { headers: { origin: 'https://boutique.example' } });
  assert.equal(r.headers.get('access-control-allow-origin'), 'https://boutique.example');
  assert.equal((await fetch(`${base}/api/public/providers/maison-a`, { headers: { origin: 'https://pirate.example' } })).headers.get('access-control-allow-origin'), null);
});

test('services: validation, approval, edits, plan limit even with simultaneous requests', async () => {
  assert.ok((await a.send('POST', '/services', service('S', { price: null }))).data.fields.price);
  assert.ok((await a.send('POST', '/services', service('S', { submit: true }))).data.fields.cover_url);
  const { item } = await a.ok('POST', '/services', service('Salon fleuri', { cover_url: '/demo/salon.jpg', submit: true }));
  assert.equal(item.status, 'pending'); aService = item.id;
  await admin.ok('POST', `/admin/services/${item.id}`, { decision: 'publish' });
  assert.equal((await a.ok('PATCH', `/services/${item.id}`, service('Salon fleuri', { cover_url: '/demo/salon.jpg', price: 1800 }))).item.status, 'published', 'a new price stays online');
  assert.equal((await a.ok('PATCH', `/services/${item.id}`, service('Salon fleuri doré', { cover_url: '/demo/salon.jpg', price: 1800 }))).item.status, 'pending', 'new content is reviewed again');
  await admin.ok('POST', `/admin/services/${item.id}`, { decision: 'publish' });
  assert.equal((await a.ok('POST', `/services/${item.id}/duplicate`)).item.status, 'draft');
  const results = await Promise.all(Array.from({ length: 8 }, (_, i) => a.send('POST', '/services', service(`Parallèle ${i}`))));
  assert.equal(results.filter((r) => r.status === 200).length, 3);
  assert.ok(results.filter((r) => r.status !== 200).every((r) => r.status === 403 && r.data.code === 'plan'));
  assert.equal((await a.ok('GET', '/services')).items.length, 5);
  assert.equal((await a.send('POST', '/packages', { name: 'P', price: 1, extras: ['x'] })).data.code, 'plan', 'Starter has no packages');
  assert.equal((await a.send('GET', '/stats')).data.code, 'plan', 'Starter has no statistics');
});

test('one provider can never read or change what belongs to another', async () => {
  assert.equal((await b.ok('GET', '/services')).items.length, 0);
  for (const [m, p, body] of [['PATCH', `/services/${aService}`, service('Piraté')], ['DELETE', `/services/${aService}`], ['POST', `/services/${aService}/duplicate`], ['POST', `/services/${aService}/active`, { active: false }]] as const) assert.equal((await b.send(m, p, body)).status, 404, `${m} ${p}`);
  const { item } = await b.ok('POST', '/packages', { name: 'Pack B', price: 1000, service_ids: [aService], extras: ['Installation'] });
  assert.deepEqual(item.service_ids, [], 'a service of another provider cannot enter a package');
  const w = new Work(pool, false), db = w.repo({ provider: bId });
  assert.equal(await db.find('services', { id: aService }), null);
  assert.equal((await db.list('providers')).length, 1);
  assert.equal((await db.list('users')).length, 1);
  assert.equal((await db.list('sessions')).length, 1);
  assert.equal(await db.update('providers', aId, { name: 'Piraté' }), null);
  await w.end(true);
  // The database itself refuses, even when the application filter is missing.
  const c = await pool.connect();
  await c.query('begin'); await c.query("select set_config('app.scope','provider',true), set_config('app.provider',$1,true)", [bId]);
  assert.equal((await c.query('select * from services where provider_id = $1', [aId])).rowCount, 0);
  await assert.rejects(c.query("insert into albums (id, provider_id, name, position) values ('x', $1, 'x', 0)", [aId]), /row-level security/);
  await c.query('rollback');
  assert.equal((await c.query('select * from providers')).rowCount, 0, 'without a scope nothing is visible');
  c.release();
});

test('uploads: type read from the content, private documents, no reuse of another file', async () => {
  const up = await a.send('POST', '/uploads?use=media', png);
  assert.equal(up.status, 200); assert.equal(up.data.kind, 'image');
  assert.equal((await fetch(base + up.data.ref)).headers.get('content-type'), 'image/png');
  assert.equal((await a.send('POST', '/uploads?use=media', Uint8Array.from(Buffer.from('<html><script>alert(1)</script></html>')))).status, 422);
  assert.equal((await guest.send('POST', '/uploads', png)).status, 401);
  assert.equal((await b.send('POST', '/media', { url: up.data.ref, kind: 'image' })).data.code, 'file');
  assert.equal((await b.send('PATCH', '/profile', { logo_url: 'https://ailleurs.example/x.png' })).data.code, 'file');
  await a.ok('POST', '/media', { url: up.data.ref, kind: 'image', name: 'x.png' });
  assert.equal((await fetch(`${base}/fichiers/${aId}/..%2f..%2fprive`)).status, 404);

  const pdf = Uint8Array.from(Buffer.from('%PDF-1.4 document de test pour la vérification'));
  const one = (await a.send('POST', '/uploads?use=document', pdf)).data;
  assert.equal((await a.send('POST', '/verification/submit')).status, 422, 'both documents are needed');
  const { document } = await a.ok('POST', '/documents', { kind: 'registration', name: 'rc.pdf', file_key: one.ref, size: one.size });
  const two = (await a.send('POST', '/uploads?use=document', png)).data;
  await a.ok('POST', '/documents', { kind: 'identity', name: 'cin.png', file_key: two.ref, size: two.size });
  assert.equal((await a.send('GET', `/documents/${document.id}/file`)).status, 200);
  assert.equal((await b.send('GET', `/documents/${document.id}/file`)).status, 404);
  assert.equal((await guest.send('GET', `/documents/${document.id}/file`)).status, 401);
  assert.equal((await fetch(`${base}/${one.ref}`)).status, 404, 'no public address for a private document');
  await a.ok('POST', '/verification/submit');
  assert.equal((await a.send('DELETE', `/documents/${document.id}`)).status, 409);
  assert.equal((await admin.send('POST', `/admin/providers/${aId}`, { verification: 'more_documents' })).status, 422, 'the team must explain');
  await admin.ok('POST', `/admin/providers/${aId}`, { verification: 'verified' });
  assert.equal((await a.ok('GET', '/me')).provider.verification, 'verified');
});

test('subscription: hidden until activated, free month only with the code, no payment', async () => {
  assert.equal((await guest.send('GET', '/public/providers/maison-a')).status, 404);
  assert.equal((await admin.send('POST', `/admin/providers/${bId}/subscription`, { action: 'trial' })).status, 409);
  await admin.ok('POST', `/admin/providers/${aId}/subscription`, { action: 'trial' });
  await admin.ok('POST', `/admin/providers/${bId}/subscription`, { action: 'activate' });
  const { subscription } = await a.ok('GET', '/subscription');
  assert.equal(subscription.status, 'trial'); assert.equal(subscription.renews_at, addMonth(dayOf(new Date())));
  await a.ok('POST', '/subscription', { action: 'change', plan: 'premium' });
  assert.equal((await a.ok('GET', '/subscription')).subscription.plan, 'starter', 'a request alone changes nothing');
  await admin.ok('POST', `/admin/providers/${aId}/subscription`, { action: 'activate' });
  assert.equal((await a.ok('GET', '/subscription')).subscription.plan, 'premium');
  assert.equal((await a.ok('GET', '/subscription')).invoices.length, 0, 'no invoice is invented');
});

test('list for the store: live providers only, Premium first, nothing private', async () => {
  const list = async (q = '') => guest.ok('GET', `/public/providers${q}`);
  const all = await list();
  assert.deepEqual(all.items.map((p: any) => [p.slug, p.premium]), [['maison-a', true], ['maison-b', false]]);
  assert.equal(all.items[0].url, `${base}/p/maison-a`);
  for (const secret of ['email', 'phone', 'whatsapp', 'status', 'id', 'verification_note']) assert.ok(!(secret in all.items[0]), secret);
  assert.deepEqual((await list('?featured=1')).items.map((p: any) => p.slug), ['maison-a']);
  const { category, city } = all.items[0], slug = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  assert.equal((await list(`?category=${slug(category)}&city=${slug(city)}`)).total, 2);
  assert.equal((await list('?city=nulle-part')).total, 0);
  assert.equal((await list('?limit=1')).items.length, 1);
  await admins((db) => db.update('providers', bId, { is_demo: true }));
  assert.deepEqual((await list()).items.map((p: any) => p.slug), ['maison-a'], 'a demo business never shows in the store');
  await admins((db) => db.update('providers', bId, { is_demo: false }));
  assert.equal((await guest.ok('GET', '/public/providers/maison-a')).store, 'https://boutique.example');
  const cors = await fetch(`${base}/api/public/providers`, { headers: { origin: 'https://boutique.example' } });
  assert.equal(cors.headers.get('access-control-allow-origin'), 'https://boutique.example');
  assert.equal(cors.headers.get('cache-control'), 'public, max-age=60');
  assert.equal((await fetch(`${base}/api/public/providers`, { headers: { origin: 'https://autre.example' } })).headers.get('access-control-allow-origin'), null);
});

test('first team account from the settings: long password, never replaced', async () => {
  assert.match(await firstAdmin(pool, 'chef@test.ma', 'court'), /12 caractères/);
  assert.equal(await firstAdmin(pool, 'chef@test.ma', 'un-mot-de-passe-long'), 'Compte équipe déjà en place.');
});

test('quote request from the public page to acceptance', async () => {
  const open = await guest.ok('GET', '/public/providers/maison-a');
  assert.deepEqual(open.services.map((s: any) => s.title), ['Salon fleuri doré'], 'drafts stay private');
  assert.equal(open.provider.email, undefined);
  const ask = { customer_name: 'Client Test', customer_email: 'client@test.ma', customer_phone: '0612345678', event_type: 'Mariage', event_date: soon, event_city: 'Tanger', guests: 150, service_id: aService, budget: 20000, message: 'Bonjour, êtes-vous libre ?' };
  assert.ok((await guest.send('POST', '/public/providers/maison-a/inquiries', { ...ask, event_date: '2020-01-01' })).data.fields.event_date);
  const { token } = await guest.ok('POST', '/public/providers/maison-a/inquiries', ask);
  assert.deepEqual(await guest.ok('POST', '/public/providers/maison-a/inquiries', { ...ask, site_web: 'http://spam' }), {});
  const { items } = await a.ok('GET', '/inquiries');
  assert.equal(items.length, 1); assert.equal(items[0].status, 'new'); assert.equal(items[0].event_date, soon);
  const id = items[0].id;
  assert.equal((await b.send('GET', `/inquiries/${id}`)).status, 404);
  assert.equal((await b.send('POST', `/inquiries/${id}/messages`, { body: 'x' })).status, 404);
  assert.equal((await a.send('PATCH', `/inquiries/${id}`, { status: 'quote_sent' })).status, 422);
  assert.equal((await a.ok('POST', `/inquiries/${id}/messages`, { body: 'Oui, la date est libre.' })).inquiry.status, 'in_progress');
  assert.equal((await a.ok('POST', `/inquiries/${id}/quote`, { amount: 18500, text: 'Décoration complète', until: soon })).inquiry.status, 'quote_sent');
  assert.ok(mails.some((m) => m.to === 'client@test.ma' && m.text.includes(`/suivi/${token}`)));
  assert.ok(mails.some((m) => m.to === 'a@test.ma' && m.subject.includes('nouvelle demande')));
  assert.equal((await guest.ok('GET', `/public/inquiries/${token}`)).inquiry.quote_amount, 18500);
  await guest.ok('POST', `/public/inquiries/${token}/reply`, { decision: 'accept', body: 'Parfait, merci.' });
  assert.deepEqual((await a.ok('GET', '/availability')).items.filter((d: any) => d.day === soon).map((d: any) => [d.status, d.note]), [['booked', `${ask.event_type} : Client Test`]]);
  assert.equal((await b.ok('GET', '/availability')).items.length, 0);
  assert.equal((await guest.send('POST', `/public/inquiries/${token}/reply`, { decision: 'decline' })).status, 409);
  assert.equal((await a.ok('GET', '/me')).counts.messages, 1);
  const full = await a.ok('GET', `/inquiries/${id}`);
  assert.equal(full.inquiry.status, 'accepted'); assert.equal(full.messages.length, 3);
  assert.equal((await a.ok('GET', '/me')).counts.messages, 0);
  assert.equal((await a.ok('GET', '/clients')).items[0].name, 'Client Test');
  assert.equal((await guest.send('GET', '/public/inquiries/devine')).status, 404);
});

test('statistics count real visits, calendar, gallery order, invoices', async () => {
  for (let i = 0; i < 3; i++) await guest.ok('POST', '/public/providers/maison-a/events', { kind: 'profile_view', city: 'Tanger' });
  await guest.ok('POST', '/public/providers/maison-a/events', { kind: 'service_view', service_id: aService });
  const s = await a.ok('GET', '/stats?range=30');
  assert.equal(s.now.views, 3); assert.equal(s.now.inquiries, 1); assert.equal(s.now.conversion, 1 / 3);
  assert.deepEqual(s.cities, [{ city: 'Tanger', count: 3 }]); assert.equal(s.services[0].title, 'Salon fleuri doré');
  assert.equal((await b.ok('GET', '/stats')).now.views, 0);
  assert.equal((await a.ok('PUT', '/availability', { days: [soon, addDays(soon, 1)], status: 'blocked', note: 'Congé' })).items.length, 2);
  assert.equal((await a.ok('PUT', '/availability', { days: [soon], status: 'free' })).items.length, 1);
  assert.equal((await b.ok('GET', '/availability')).items.length, 0);
  const ids: string[] = [];
  for (let i = 0; i < 3; i++) ids.push((await b.ok('POST', '/media', { url: `/demo/p${i}.jpg`, kind: 'image' })).media.id);
  await b.ok('PUT', '/media/order', { ids: [ids[2], ids[0], ids[1]] });
  assert.deepEqual((await b.ok('GET', '/gallery')).media.map((m: any) => m.id), [ids[2], ids[0], ids[1]]);
  await admins((db) => db.insert('invoices', { provider_id: aId, number: 'TEST-1', plan: 'pro', amount: 259, issued_on: '2026-11-01', status: 'due', is_demo: true }));
  const id = (await a.ok('GET', '/subscription')).invoices[0].id;
  const pdf = await a.send('GET', `/invoices/${id}/pdf`);
  assert.equal(pdf.headers.get('content-type'), 'application/pdf'); assert.match(pdf.data.toString('latin1'), /^%PDF-1\.4[\s\S]*%%EOF$/);
  assert.equal((await b.send('GET', `/invoices/${id}/pdf`)).status, 404);
});

test('deleting a service empties it from packages', async () => {
  const s = (await b.ok('POST', '/services', service('Tables'))).item;
  const p = (await b.ok('POST', '/packages', { name: 'Pack', price: 100, service_ids: [s.id] })).item;
  await b.ok('DELETE', `/services/${s.id}`);
  assert.deepEqual((await b.ok('GET', '/packages')).items.find((x: any) => x.id === p.id).service_ids, []);
});

test('password: change, reset by email once, suspension', async () => {
  const other = new Browser();
  await other.ok('POST', '/auth/login', { email: 'a@test.ma', password: 'motdepasse1' });
  assert.ok((await a.send('POST', '/settings/password', { current: 'faux', password: 'nouveau-mdp-1' })).data.fields.current);
  await a.ok('POST', '/settings/password', { current: 'motdepasse1', password: 'nouveau-mdp-1' });
  assert.equal((await other.send('GET', '/me')).status, 401, 'other devices are signed out');
  await a.ok('GET', '/me');
  await guest.ok('POST', '/auth/forgot', { email: 'a@test.ma' });
  const token = /nouveau-mot-de-passe\/([\w-]+)/.exec(mails.at(-1)!.text)![1];
  await guest.ok('POST', '/auth/reset', { token, password: 'encore-un-mdp' });
  assert.equal((await guest.send('POST', '/auth/reset', { token, password: 'encore-un-mdp' })).status, 422);
  assert.equal((await a.send('GET', '/me')).status, 401);
  await a.ok('POST', '/auth/login', { email: 'a@test.ma', password: 'encore-un-mdp' });
  await admin.ok('POST', `/admin/providers/${aId}`, { status: 'suspended' });
  assert.equal((await a.send('GET', '/me')).data.code, 'suspended');
  assert.equal((await guest.send('GET', '/public/providers/maison-a')).status, 404);
  await a.ok('POST', '/auth/logout');
  assert.equal((await a.send('GET', '/me')).status, 401);
});

test('dates and phone numbers', () => {
  assert.equal(addMonth('2027-01-31'), '2027-02-28');
  assert.equal(addMonth('2026-12-15'), '2027-01-15');
  assert.equal(addMonth('2026-03-01', -11), '2025-04-01');
  assert.equal(waNumber('06 12 34 56 78'), '212612345678');
  assert.equal(waNumber('+212 612-345678'), '212612345678');
});
