// The portal on Shopify's own hosting (Oxygen). Data and photos stay in the store's Shopify account.
import page from 'virtual:page';
import { ApiError, type Ctx } from '../core/api.ts';
import { api, firstAdmin, pageRules, secureHeaders, type Host } from '../core/web.ts';
import { Shopify } from './admin-api.ts';
import { transaction, type Work } from './data.ts';
import { fileStore } from './files.ts';
import { digest, hashPassword, newToken, verifyPassword } from './secrets.ts';

/** Set in Shopify: Hydrogen > the storefront > Environments and variables. PUBLIC_STORE_DOMAIN is filled in by Shopify. */
export interface Env {
  PUBLIC_STORE_DOMAIN?: string; SHOPIFY_CLIENT_ID?: string; SHOPIFY_CLIENT_SECRET?: string; ADMIN_EMAIL?: string; ADMIN_PASSWORD?: string;
  STORE_URL?: string; APP_URL?: string; BREVO_API_KEY?: string; MAIL_FROM?: string;
}
interface Later { waitUntil(p: Promise<unknown>): void }
const NEEDED = ['PUBLIC_STORE_DOMAIN', 'SHOPIFY_CLIENT_ID', 'SHOPIFY_CLIENT_SECRET', 'ADMIN_EMAIL', 'ADMIN_PASSWORD'] as const;
const SCOPES = ['read_files', 'write_files'];
/** Address of the scripts, styles and pictures of the site: Shopify puts them on its own network. */
const ASSETS = import.meta.env.BASE_URL, onNetwork = /^https?:/.test(ASSETS);

let shared: { key: string; shopify: Shopify; files: ReturnType<typeof fileStore> } | null = null;
const connect = (env: Env) => {
  const key = `${env.PUBLIC_STORE_DOMAIN} ${env.SHOPIFY_CLIENT_ID} ${env.SHOPIFY_CLIENT_SECRET}`;
  if (shared?.key !== key) { const shopify = new Shopify(env.PUBLIC_STORE_DOMAIN!, env.SHOPIFY_CLIENT_ID!, env.SHOPIFY_CLIENT_SECRET!); shared = { key, shopify, files: fileStore(shopify) }; }
  return shared!;
};

/** Attempts are counted in this server's memory and in the data center's cache, which the other servers share. */
const seen = new Map<string, { n: number; until: number }>();
const cache = (name: string) => (typeof caches === 'undefined' ? null : caches.open(name).catch(() => null));
async function allow(key: string, max: number, minutes: number) {
  const now = Date.now(), slot = Math.floor(now / (minutes * 60_000)), id = `${key} ${slot}`, store = await cache('mn-essais'), at = `https://essais.invalid/${encodeURIComponent(id)}`;
  if (seen.size > 5000) for (const [k, v] of seen) if (v.until < now) seen.delete(k);
  const known = Number(await (await store?.match(at))?.text()) || 0, n = Math.max(seen.get(id)?.n ?? 0, known) + 1;
  seen.set(id, { n, until: now + minutes * 60_000 });
  await store?.put(at, new Response(String(n), { headers: { 'cache-control': `max-age=${minutes * 60}` } }));
  return n <= max;
}

async function sendMail(env: Env, to: string, subject: string, text: string) {
  const [, name, email] = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(env.MAIL_FROM!) ?? [null, 'MOUNASABATI', env.MAIL_FROM!.trim()];
  const r = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'api-key': env.BREVO_API_KEY!, 'content-type': 'application/json' }, body: JSON.stringify({ sender: { name, email }, to: [{ email: to }], subject: subject.replace(/[\r\n]+/g, ' '), textContent: text }) });
  if (!r.ok) console.error('[mail]', r.status, (await r.text()).slice(0, 300));
}

function hosting(env: Env, later: Later, appUrl: string): Host & { admin(): Promise<string> } {
  const { shopify, files } = connect(env), storeUrl = (env.STORE_URL || `https://${env.PUBLIC_STORE_DOMAIN}`).replace(/\/$/, ''), mails = !!(env.BREVO_API_KEY && env.MAIL_FROM);
  /** Emails leave and files are erased only once the change is saved. */
  const run = async <T>(work: (ctx: Ctx) => Promise<{ ok: boolean; value: T }>, home: string) => {
    let after: (() => Promise<unknown>)[] = [];
    const value = await transaction(shopify, async (data: Work) => {
      after = [];
      const ctx: Ctx = {
        repo: (s) => data.repo(s), now: () => new Date(), hash: hashPassword, verify: verifyPassword, token: newToken, digest,
        mail: async (to, subject, text) => { if (mails) after.push(() => sendMail(env, to, subject, text)); return mails; },
        ownsFile: files.owns(home), removeFile: async (ref) => { after.push(() => files.remove(ref)); }, appUrl, storeUrl,
      };
      const out = await work(ctx);
      if (!out.ok) after = after.filter(() => false);
      return out;
    });
    for (const task of after) later.waitUntil(task().catch((e) => console.error('[suite]', e)));
    return value;
  };
  return {
    appUrl, storeUrl, storefronts: [...new Set([new URL(storeUrl).origin, `https://${env.PUBLIC_STORE_DOMAIN}`])], allow,
    run: async (write, work) => run(work, write ? await files.ready() : ''),
    save: files.save, readPrivate: files.readPrivate,
    admin: () => run(async (ctx) => ({ ok: true, value: await firstAdmin(ctx, env.ADMIN_EMAIL!, env.ADMIN_PASSWORD!) }), ''),
  };
}

/** /sante says in plain words what is still missing. It never shows a value. */
async function health(env: Env) {
  const missing = NEEDED.filter((n) => !env[n]), say = (status: number, text: string) => new Response(text, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
  if (missing.length) return say(503, `Il manque ces variables dans Shopify : ${missing.join(', ')}`);
  if (env.ADMIN_PASSWORD!.length < 12) return say(503, 'ADMIN_PASSWORD doit avoir 12 caractères au moins.');
  try {
    const { currentAppInstallation: app } = await connect(env).shopify.ask('query Health { currentAppInstallation { accessScopes { handle } } }');
    const has = app.accessScopes.map((s: { handle: string }) => s.handle), lacks = SCOPES.filter((s) => !has.includes(s));
    if (lacks.length) return say(503, `L'application n'a pas encore ces autorisations : ${lacks.join(', ')}`);
  } catch (e) { console.error('[sante]', e); return say(503, `Shopify ne répond pas comme prévu. ${(e as Error).message.startsWith('Shopify refuse') ? (e as Error).message : ''}`.trim()); }
  return say(200, `ok${env.BREVO_API_KEY && env.MAIL_FROM ? '' : '\nLes emails sont éteints : BREVO_API_KEY et MAIL_FROM sont vides.'}`);
}

async function respond(request: Request, env: Env, later: Later): Promise<Response> {
  const url = new URL(request.url), appUrl = (env.APP_URL || url.origin).replace(/\/$/, ''), path = url.pathname;
  if (path === '/sante') return health(env);
  const ready = NEEDED.every((n) => env[n]);
  if (path.startsWith('/api/')) {
    if (!ready) return Response.json({ error: 'L’espace prestataire n’est pas encore configuré.', code: 'setup', fields: {} }, { status: 503 });
    const host = hosting(env, later, appUrl);
    if (path === '/api/public/providers' && request.method === 'GET') return shopList(host, request, later);
    if (path === '/api/auth/login' && request.method === 'POST' && !teamReady) {
      const { email } = ((await request.clone().json().catch(() => null)) ?? {}) as { email?: unknown };
      if (typeof email === 'string' && email.trim().toLowerCase() === env.ADMIN_EMAIL!.trim().toLowerCase()) try { console.log('[équipe]', await host.admin()); teamReady = true; } catch (e) { console.error('[équipe]', e); }
    }
    return api(host, request, visitor(request));
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405 });
  if (path.startsWith('/videos/')) {
    const film = ready ? await connect(env).files.video(path) : null;
    if (!film) return new Response(null, { status: 404 });
    return film.url ? new Response(null, { status: 302, headers: { location: film.url, 'cache-control': 'public, max-age=3600' } }) : new Response(null, { status: 404, headers: { 'retry-after': '30', 'cache-control': 'no-store' } });
  }
  if (path.startsWith('/fichiers/')) return new Response(null, { status: 404 }); // addresses of the other hosting
  if (/\.[a-z0-9]+$/i.test(path)) return onNetwork && /^\/(demo\/[\w-]+\.jpg|favicon\.svg)$/.test(path) ? new Response(null, { status: 302, headers: { location: ASSETS.replace(/\/$/, '') + path, 'cache-control': 'public, max-age=3600' } }) : new Response(null, { status: 404 });
  const files = ` https://cdn.shopify.com${onNetwork && !ASSETS.startsWith('https://cdn.shopify.com') ? ` ${new URL(ASSETS).origin}` : ''}`;
  return new Response(request.method === 'HEAD' ? null : page, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'content-security-policy': pageRules(files) } });
}
let teamReady = false;
const visitor = (r: Request) => { const raw = r.headers.get('oxygen-buyer-city') ?? ''; let city = raw; try { city = decodeURIComponent(raw); } catch { /* keep it as it came */ } return { ip: r.headers.get('oxygen-buyer-ip') ?? '', city }; };

/** The list shown in the store is the same for everyone: it is read again once a minute at most. */
async function shopList(host: Host, request: Request, later: Later) {
  const store = await cache('mn-liste'), url = new URL(request.url), key = `https://liste.invalid/${encodeURIComponent(host.appUrl)}${url.search}`, kept = await store?.match(key);
  const from = request.headers.get('origin'), open = !!from && host.storefronts.includes(from);
  if (kept) { const h = new Headers(kept.headers); h.set('vary', 'origin'); h.delete('access-control-allow-origin'); if (open) h.set('access-control-allow-origin', from!); return new Response(kept.body, { status: 200, headers: h }); }
  const fresh = await api(host, request, visitor(request));
  if (store && fresh.status === 200) later.waitUntil(store.put(key, fresh.clone()));
  return fresh;
}

export default {
  async fetch(request: Request, env: Env, later: Later): Promise<Response> {
    let answer: Response;
    try { answer = await respond(request, env, later); } catch (e) { console.error('[http]', e); answer = new Response(null, { status: e instanceof ApiError ? e.status : 500 }); }
    return secureHeaders(answer, request.url.startsWith('https:'));
  },
};
