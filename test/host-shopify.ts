// The file that runs on Shopify's hosting, in front of a stand-in for the store's Shopify account.
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { Ctx } from '../core/api.ts';
import type { Repo, Scope } from '../core/schema.ts';
import { firstAdmin } from '../core/web.ts';
import { listen } from '../server/http.ts';
import { Shopify } from '../shopify/admin-api.ts';
import { transaction } from '../shopify/data.ts';
import { hashPassword } from '../shopify/secrets.ts';
import { fakeShopify, STORE } from './fake-shopify.ts';

export async function start() {
  const shop = fakeShopify(), mails: { to: string; subject: string; text: string }[] = [], real = globalThis.fetch;
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = String(input?.url ?? input);
    if (url.startsWith('http://127.0.0.1')) return real(input, init);
    const request = new Request(input, init);
    if (url === 'https://api.brevo.com/v3/smtp/email') { const m = (await request.json()) as any; mails.push({ to: m.to[0].email, subject: m.subject, text: m.textContent }); return new Response('{}', { status: 201 }); }
    const r = await shop.answer(request);
    if (!r) throw new Error(`No network in tests: ${url}`);
    return r;
  }) as typeof fetch;
  const worker = (await import('./worker-built.ts')).default;
  const env = { PUBLIC_STORE_DOMAIN: STORE, SHOPIFY_CLIENT_ID: 'id-test', SHOPIFY_CLIENT_SECRET: 'cle-test', ADMIN_EMAIL: 'chef@test.ma', ADMIN_PASSWORD: 'un-mot-de-passe-long', STORE_URL: 'https://boutique.example', BREVO_API_KEY: 'x', MAIL_FROM: 'MOUNASABATI <bonjour@test.ma>' };
  const pending = new Set<Promise<unknown>>();
  const from = { ip: '1.2.3.4' };
  let origin = '';
  const server = listen('http://127.0.0.1', async (r) => {
    // Shopify gives every request its real address.
    const request = new Request(origin + new URL(r.url).pathname + new URL(r.url).search, r);
    request.headers.set('oxygen-buyer-ip', from.ip);
    const out = await worker.fetch(request, env, { waitUntil: (p: Promise<unknown>) => { pending.add(p); void p.finally(() => pending.delete(p)); } });
    await Promise.all(pending);
    return out;
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const base = (origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`), shopify = new Shopify(STORE, 'id-test', 'cle-test');
  const as = <T>(scope: Scope, run: (db: Repo) => Promise<T>) => transaction(shopify, async (w) => ({ ok: true, value: await run(w.repo(scope)) }));
  return {
    base, mails, as, from, shop, env, worker, shopify, admins: <T>(run: (db: Repo) => Promise<T>) => as('system', run),
    firstTeam: (email: string, password: string) => transaction(shopify, async (w) => ({ ok: true, value: await firstAdmin({ repo: (s) => w.repo(s), now: () => new Date(), hash: hashPassword } as Ctx, email, password) })),
    typeOfPublic: async (ref: string) => ([...shop.files.values()].some((f) => ref.includes(`/${f.name}?`) && f.bytes.subarray(1, 4).toString() === 'PNG') ? 'image/png' : null),
    /** Nothing of one provider is written in the document of another. */
    async isolation(aId: string, bId: string) {
      const seenBy = async (id: string) => { const out: any[] = []; await as({ provider: id }, async (db) => { for (const t of ['albums', 'media', 'clients', 'inquiries', 'messages', 'notifications', 'activity', 'services', 'packages', 'documents'] as const) out.push(...(await db.list(t))); }); return out; };
      assert.ok((await seenBy(bId)).every((r) => r.provider_id === bId));
      assert.ok([...shop.fields.keys()].some((k) => k.includes(aId)) && [...shop.fields.values()].every((v) => !v.includes('@test.ma')), 'data is stored apart and compressed');
    },
    async stop() { server.closeAllConnections(); server.close(); globalThis.fetch = real; },
  };
}
