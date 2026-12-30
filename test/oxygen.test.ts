// The built file inside Shopify's own runtime (MiniOxygen), not Node: no Buffer, no disk, real streams and cache.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, test } from 'node:test';
import { createMiniOxygen } from '@shopify/mini-oxygen';
import { fakeShopify, STORE } from './fake-shopify.ts';

const shop = fakeShopify(), bindings = { PUBLIC_STORE_DOMAIN: STORE, SHOPIFY_CLIENT_ID: 'id-test', SHOPIFY_CLIENT_SECRET: 'cle-test', ADMIN_EMAIL: 'chef@test.ma', ADMIN_PASSWORD: 'un-mot-de-passe-long' };
const oxygen = createMiniOxygen({
  workers: [{ name: 'main', modules: true, script: readFileSync(new URL('../dist/server/index.js', import.meta.url), 'utf8'), bindings, ...(process.env.COMPAT ? { compatibilityDate: process.env.COMPAT } : {}),
    outboundService: async (r: any) => (await shop.answer(new Request(r.url, { method: r.method, headers: Object.fromEntries(r.headers), body: r.method === 'GET' ? undefined : await r.arrayBuffer() }))) ?? new Response('no network in tests', { status: 599 }) } as any],
} as any);
const { workerUrl } = (await oxygen.ready) as { workerUrl: URL }, base = workerUrl.origin;
after(() => oxygen.dispose());
const call = async (cookie: string, method: string, path: string, body?: unknown) => {
  const raw = body instanceof Uint8Array, r = await fetch(`${base}/api${path}`, { method, headers: { origin: base, cookie, ...(body && !raw ? { 'content-type': 'application/json' } : {}) }, body: body === undefined ? undefined : raw ? (body as BodyInit) : JSON.stringify(body) });
  return { status: r.status, headers: r.headers, cookie: r.headers.get('set-cookie')?.split(';')[0] ?? '', data: (r.headers.get('content-type') ?? '').includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()) } as { status: number; headers: Headers; cookie: string; data: any };
};
const good = async (...a: Parameters<typeof call>) => { const r = await call(...a); assert.equal(r.status, 200, `${a[1]} ${a[2]}: ${JSON.stringify(r.data)}`); return r; };

test('from signup to a client request, in Shopify’s runtime', async () => {
  assert.equal(await (await fetch(`${base}/sante`)).text().then((t) => t.split('\n')[0]), 'ok');
  assert.match(await (await fetch(`${base}/connexion`)).text(), /id="app"/);
  const { cookie } = await good('', 'POST', '/auth/signup', { business: 'Maison Zellij', name: 'Test', email: 'z@test.ma', password: 'motdepasse1', phone: '0612345678', category: 'Traiteurs', city: 'Fès', plan: 'premium', terms: true });
  const { provider } = (await good(cookie, 'GET', '/me')).data;

  const png = new Uint8Array(6 * 1024 * 1024).map((_, i) => i % 251); png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const photo = (await good(cookie, 'POST', '/uploads?use=media', png)).data;
  assert.ok([...shop.files.values()].at(-1)!.bytes.equals(Buffer.from(png)));
  const mp4 = new Uint8Array(60 * 1024 * 1024).fill(7); mp4.set(Buffer.from('\0\0\0\x20ftypisom', 'latin1'));
  assert.equal((await good(cookie, 'POST', '/uploads?use=media', mp4)).data.kind, 'video');
  assert.equal([...shop.files.values()].at(-1)!.bytes.length, mp4.length);
  const pdf = new Uint8Array(9 * 1024 * 1024).map((_, i) => (i * 7) % 256); pdf.set(Buffer.from('%PDF-1.7'));
  const paper = (await good(cookie, 'POST', '/uploads?use=document', pdf)).data;
  const { document } = (await good(cookie, 'POST', '/documents', { kind: 'identity', name: 'cin.pdf', file_key: paper.ref, size: paper.size })).data;
  assert.ok((await good(cookie, 'GET', `/documents/${document.id}/file`)).data.equals(Buffer.from(pdf)));

  const { item } = (await good(cookie, 'POST', '/services', { title: 'Diffa', category: 'Traiteurs', description: 'Une description assez longue pour être envoyée.', price: 9000, price_type: 'from', cover_url: photo.ref, submit: true })).data;
  const team = (await good('', 'POST', '/auth/login', { email: 'chef@test.ma', password: bindings.ADMIN_PASSWORD })).cookie;
  await good(team, 'POST', `/admin/services/${item.id}`, { decision: 'publish' });
  await good(team, 'POST', `/admin/providers/${provider.id}/subscription`, { action: 'activate' });

  const list = await good('', 'GET', '/public/providers');
  assert.equal(list.data.items[0].cover_url, photo.ref); assert.equal(list.headers.get('cache-control'), 'public, max-age=60');
  const again = await fetch(`${base}/api/public/providers`, { headers: { origin: `https://${STORE}` } });
  assert.equal(again.headers.get('access-control-allow-origin'), `https://${STORE}`); assert.equal(((await again.json()) as any).total, 1);
  const { token } = (await good('', 'POST', `/public/providers/${provider.slug}/inquiries`, { customer_name: 'Salma', customer_email: 's@test.ma', event_type: 'Mariage', message: 'Bonjour' })).data;
  const { inquiry } = (await good(cookie, 'GET', '/inquiries')).data.items.map((i: any) => ({ inquiry: i }))[0];
  await good('', 'POST', `/public/inquiries/${token}/reply`, { body: 'Merci' });
  assert.equal((await good('', 'GET', `/public/inquiries/${token}`)).data.messages.length, 1);
  assert.equal((await call(cookie, 'GET', `/inquiries/${inquiry.id}`)).status, 200);
});

test('attempts are limited there too', async () => {
  const all: number[] = []; for (let i = 0; i < 7; i++) all.push((await call('', 'POST', '/auth/forgot', { email: 'personne@test.ma' })).status);
  assert.equal(all.at(-1), 429); assert.equal(all[0], 200);
});
