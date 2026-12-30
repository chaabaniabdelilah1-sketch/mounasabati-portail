// What only Shopify's hosting does: saving in the store's account, conflicts, big files, setup messages.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { demoData } from '../core/demo.ts';
import type { Table } from '../core/schema.ts';
import { hashPassword as nodeHash, verifyPassword as nodeVerify } from '../server/passwords.ts';
import { folder } from '../shopify/files.ts';
import { hashPassword, verifyPassword } from '../shopify/secrets.ts';
import { start } from './host-shopify.ts';

const host = await start(), { base, shop, env, worker, as, admins, from } = host;
after(() => host.stop());
const idle = { waitUntil() {} };
const call = async (cookie: string, method: string, path: string, body?: unknown) => {
  const raw = body instanceof Uint8Array, r = await fetch(`${base}/api${path}`, { method, headers: { origin: base, cookie, ...(body && !raw ? { 'content-type': 'application/json' } : {}) }, body: body === undefined ? undefined : raw ? (body as BodyInit) : JSON.stringify(body) });
  return { status: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0] ?? '', type: r.headers.get('content-type') ?? '', data: (r.headers.get('content-type') ?? '').includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()) } as { status: number; cookie: string; type: string; data: any };
};
const signup = (business: string, email: string) => call('', 'POST', '/auth/signup', { business, name: 'Test', email, password: 'motdepasse1', phone: '0612345678', category: 'Traiteurs', city: 'Fès', plan: 'pro', terms: true });

test('the page and its files', async () => {
  const page = await fetch(`${base}/inscription`), html = await page.text();
  assert.equal(page.status, 200); assert.match(html, /<div id="app">/); assert.match(page.headers.get('content-security-policy')!, /img-src [^;]*https:\/\/cdn\.shopify\.com/);
  assert.equal((await fetch(`${base}/p/x`, { method: 'POST' })).status, 405);
  assert.equal((await fetch(`${base}/.env`)).status, 404);
});

test('/sante says what is missing, and never shows a value', async () => {
  const ask = async (e: object) => { const r = await worker.fetch(new Request(`${base}/sante`), e, idle); return [r.status, await r.text()] as const; };
  assert.deepEqual(await ask({ PUBLIC_STORE_DOMAIN: env.PUBLIC_STORE_DOMAIN }), [503, 'Il manque ces variables dans Shopify : SHOPIFY_CLIENT_ID, SHOPIFY_CLIENT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD']);
  assert.match((await ask({ ...env, ADMIN_PASSWORD: 'court' }))[1], /12 caractères/);
  const wrong = await ask({ ...env, SHOPIFY_CLIENT_SECRET: 'fausse-cle' });
  assert.equal(wrong[0], 503); assert.match(wrong[1], /SHOPIFY_CLIENT_SECRET/); assert.ok(!wrong[1].includes('fausse-cle'));
  shop.grant(['read_files']); assert.match((await ask(env))[1], /write_files/); shop.grant(['read_files', 'write_files']);
  assert.deepEqual(await ask(env), [200, 'ok']);
  const off = await worker.fetch(new Request(`${base}/api/auth/me`), {}, idle);
  assert.equal(off.status, 503); assert.equal(((await off.json()) as any).code, 'setup');
});

test('the team account appears at its first sign-in', async () => {
  assert.equal((await call('', 'POST', '/auth/login', { email: 'chef@test.ma', password: 'mauvais-mot-de-passe' })).status, 401);
  const r = await call('', 'POST', '/auth/login', { email: ' Chef@test.ma', password: env.ADMIN_PASSWORD });
  assert.equal(r.status, 200); assert.equal(r.data.user.role, 'admin');
  assert.equal(await admins((db) => db.count('users', { role: 'admin' })), 1);
});

test('two people with the same address at the same moment: one account', async () => {
  const all = await Promise.all(Array.from({ length: 4 }, (_, i) => signup(`Double ${i}`, 'double@test.ma')));
  assert.equal(all.filter((r) => r.status === 200).length, 1);
  assert.equal(await admins((db) => db.count('users', { email: 'double@test.ma' })), 1);
  assert.equal((await admins((db) => db.list('providers'))).filter((p) => p.name.startsWith('Double')).length, 1, 'nothing is left of the refused ones');
});

test('visits counted at the same moment are all kept; an announcement reaches everyone', async () => {
  const { cookie } = await signup('Visites', 'visites@test.ma'), { provider } = (await call(cookie, 'GET', '/me')).data;
  await Promise.all(Array.from({ length: 12 }, () => as('system', (db) => db.bump({ provider_id: provider.id, day: '2026-12-30', kind: 'profile_view', service_id: null, city: '', count: 1 }))));
  assert.equal((await as({ provider: provider.id }, (db) => db.list('stats')))[0].count, 12);
  assert.ok(shop.calls.stale > 0, 'the test really had conflicts');
  const team = (await call('', 'POST', '/auth/login', { email: 'chef@test.ma', password: env.ADMIN_PASSWORD })).cookie;
  await admins(async (db) => { for (let i = 0; i < 45; i++) await db.insert('providers', { id: `p-${i}`, slug: `p-${i}`, name: `P ${i}` }); });
  const sent = await call(team, 'POST', '/admin/announcements', { title: 'Bonjour', body: 'Message' });
  assert.equal(sent.status, 200);
  for (const id of ['p-0', 'p-44', provider.id]) assert.equal((await as({ provider: id }, (db) => db.list('notifications', { kind: 'announcement' }))).length, 1);
});

test('Shopify slowing us down is waited out; a refused save changes nothing', async () => {
  const { cookie } = await signup('Lent', 'lent@test.ma');
  shop.slowDown(2);
  assert.equal((await call(cookie, 'GET', '/me')).status, 200);
  assert.equal(shop.calls.slowed, 2);
  const before = [...shop.fields.entries()].join();
  await assert.rejects(as('system', async (db) => { await db.insert('clients', { provider_id: 'p-0', name: 'x' }); await db.list('messages'); }), /which provider/);
  assert.equal([...shop.fields.entries()].join(), before);
});

test('a provider with years of data still fits, and reads back exactly', async () => {
  const pid = 'p-1', noise = (n: number) => Array.from({ length: n }, () => Math.random().toString(36).slice(2, 10)).join(' ');
  await as('system', async (db) => { for (let i = 0; i < 900; i++) await db.insert('inquiries', { provider_id: pid, token: `t${i}~${pid}`, customer_name: `Client ${i} é ع`, message: noise(60) }); });
  const parts = [...shop.fields.keys()].filter((k) => k.startsWith(`mn-demandes-${pid}/`)).length;
  assert.ok(parts > 2, `several parts (${parts})`);
  const back = await as({ provider: pid }, (db) => db.list('inquiries'));
  assert.equal(back.length, 900); assert.equal(back[899].customer_name, 'Client 899 é ع');
  await as({ provider: pid }, async (db) => { for (const i of await db.list('inquiries')) if (i.token !== `t5~${pid}`) await db.remove('inquiries', i.id); });
  assert.deepEqual((await as('system', (db) => db.list('inquiries', { provider_id: pid }))).map((i) => i.token), [`t5~${pid}`], 'old parts left over are ignored');
});

test('too many tries from one place are stopped, others go on', async () => {
  from.ip = '9.9.9.9';
  const all = []; for (let i = 0; i < 7; i++) all.push((await call('', 'POST', '/auth/forgot', { email: 'personne@test.ma' })).status);
  assert.deepEqual(all, [200, 200, 200, 200, 200, 200, 429]);
  from.ip = '8.8.8.8';
  assert.equal((await call('', 'POST', '/auth/forgot', { email: 'personne@test.ma' })).status, 200);
});

test('photos, videos and papers', async () => {
  const { cookie } = await signup('Fichiers', 'fichiers@test.ma'), { provider } = (await call(cookie, 'GET', '/me')).data, other = (await signup('Autres', 'autres@test.ma')).cookie;
  const png = new Uint8Array(3 * 1024 * 1024).map((_, i) => i % 251); png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const photo = await call(cookie, 'POST', '/uploads?use=media', png);
  assert.equal(photo.status, 200, JSON.stringify(photo.data)); assert.match(photo.data.ref, new RegExp(`^https://cdn\\.shopify\\.com/s/files/1/0123/4567/8901/files/mn-${provider.id}-`));
  assert.ok([...shop.files.values()].at(-1)!.bytes.equals(Buffer.from(png)), 'not one byte changed on the way');
  assert.equal((await call(other, 'PATCH', '/profile', { logo_url: photo.data.ref })).data.code, 'file');
  assert.equal((await call(cookie, 'PATCH', '/profile', { logo_url: photo.data.ref.replace('0123/4567/8901', '0999/0000/0001') })).data.code, 'file', 'a file of another store is refused');
  assert.equal((await call(cookie, 'PATCH', '/profile', { logo_url: photo.data.ref })).status, 200);
  const { media } = (await call(cookie, 'POST', '/media', { url: photo.data.ref, kind: 'image', name: 'a.png' })).data;
  const jpg = new Uint8Array(100); jpg.set([0xff, 0xd8, 0xff]);
  assert.equal((await call(cookie, 'POST', '/uploads?use=media', jpg)).status, 422, 'a photo Shopify cannot open');

  const mp4 = new Uint8Array(900_000); mp4.set(Buffer.from('\0\0\0\x20ftypisom', 'latin1'));
  const film = await call(cookie, 'POST', '/uploads?use=media', mp4);
  assert.equal(film.status, 200, JSON.stringify(film.data)); assert.equal(film.data.kind, 'video'); assert.match(film.data.ref, /^\/videos\//);
  const look = () => fetch(base + film.data.ref, { redirect: 'manual' });
  assert.equal((await look()).status, 404, 'still being prepared');
  await new Promise((r) => setTimeout(r, 900));
  const ready = await look(); assert.equal(ready.status, 302); assert.match(ready.headers.get('location')!, /^https:\/\/cdn\.shopify\.com\/videos\//);
  assert.equal((await fetch(base + film.data.ref.replace(provider.id, crypto.randomUUID()), { redirect: 'manual' })).status, 404);
  const kept = (await call(cookie, 'POST', '/media', { url: film.data.ref, kind: 'video', name: 'b.mp4' })).data.media, before = shop.files.size;
  assert.equal((await call(cookie, 'DELETE', `/media/${kept.id}`)).status, 200);
  assert.equal(shop.files.size, before - 1, 'the video leaves the store with it');
  await call(cookie, 'DELETE', `/media/${media.id}`);
  assert.equal(shop.files.size, before - 1, 'the photo is still the logo, so it stays');

  const pdf = new Uint8Array(4_500_000).map((_, i) => (i * 7) % 256); pdf.set(Buffer.from('%PDF-1.7'));
  const paper = await call(cookie, 'POST', '/uploads?use=document', pdf);
  assert.equal(paper.status, 200, JSON.stringify(paper.data)); assert.match(paper.data.ref, /^prive\//);
  const { document } = (await call(cookie, 'POST', '/documents', { kind: 'identity', name: 'cin.pdf', file_key: paper.data.ref, size: paper.data.size })).data;
  const opened = await call(cookie, 'GET', `/documents/${document.id}/file`);
  assert.equal(opened.type, 'application/pdf'); assert.ok(opened.data.equals(Buffer.from(pdf)));
  assert.equal((await call(other, 'GET', `/documents/${document.id}/file`)).status, 404);
  assert.ok(![...shop.files.values()].some((f) => f.bytes.includes('%PDF')), 'papers never reach the public files');
  assert.equal((await call(cookie, 'DELETE', `/documents/${document.id}`)).status, 200);
  assert.ok(![...shop.fields.keys()].some((k) => k.startsWith('mn-prive-')), 'a deleted paper is really gone');
  const heavy = new Uint8Array(11 * 1024 * 1024); heavy.set(Buffer.from('%PDF-1.7'));
  assert.equal((await call(cookie, 'POST', '/uploads?use=document', heavy)).status, 413);
});

test('passwords move between the two hostings', async () => {
  assert.ok(await verifyPassword('كلمة-Sécurité 1', await nodeHash('كلمة-Sécurité 1')));
  assert.ok(await nodeVerify('كلمة-Sécurité 1', await hashPassword('كلمة-Sécurité 1')));
  assert.ok(!(await verifyPassword('autre', await nodeHash('كلمة'))));
  assert.ok(!(await verifyPassword('autre', '')));
  assert.equal(folder('12345678901'), '0123/4567/8901');
});

test('every table keeps its rows through a save', async () => {
  const data = demoData(new Date(), { provider: 'x', admin: 'y' }), pid = data.providers[0].id;
  await admins(async (db) => { for (const t of Object.keys(data) as Table[]) for (const r of data[t]) if (t !== 'stats') await db.insert(t, r as never); });
  for (const t of ['services', 'packages', 'albums', 'media', 'clients', 'inquiries', 'messages', 'availability', 'invoices', 'documents'] as const) assert.deepEqual(await as({ provider: pid }, (db) => db.list(t, {}, { order: 'id' })), [...data[t]].filter((r) => r.provider_id === pid).sort((a, b) => (a.id < b.id ? -1 : 1)), t);
});
