// The portal's web address, the same on every hosting: who may ask, how often, with which session.
import { ApiError, handle, SESSION_DAYS, userOf, type Ctx } from './api.ts';
import { recognise, type Upload, type Use } from './files.ts';
import { invoicePdf } from './pdf.ts';

/** What a hosting provides. */
export interface Host {
  appUrl: string;
  storeUrl: string;
  /** Sites (the MOUNASABATI store) whose pages may use the public routes. */
  storefronts: string[];
  /** Runs one request on the data. Its changes are saved only when `ok` is true. It may run twice when two people change the same thing. */
  run<T>(write: boolean, work: (ctx: Ctx) => Promise<{ ok: boolean; value: T }>): Promise<T>;
  /** Counts one attempt. False above `max` attempts in the time given. */
  allow(key: string, max: number, minutes: number): boolean | Promise<boolean>;
  save(file: Upload, providerId: string, use: Use, size: number | null): Promise<{ ref: string; size: number }>;
  readPrivate(ref: string): Promise<Response | null>;
}
export interface Visitor { ip: string; city: string }

const LIMITS: [RegExp, number, number][] = [[/^POST \/auth\/login$/, 20, 15], [/^POST \/auth\/signup$/, 6, 60], [/^POST \/auth\/(forgot|reset)$/, 6, 60], [/^POST \/public\/providers\/[^/]+\/inquiries$/, 8, 60], [/^POST \/public\/inquiries\//, 30, 60], [/^POST \/public\/providers\/[^/]+\/events$/, 120, 5]];
const MAX_BODY = 1024 * 1024;

async function readJson(request: Request) {
  const parts: Uint8Array[] = [], reader = request.body?.getReader();
  let size = 0;
  for (;;) {
    const { value, done } = (await reader?.read()) ?? { done: true, value: undefined };
    if (done || !value) break;
    if ((size += value.length) > MAX_BODY) { await reader!.cancel().catch(() => {}); throw new ApiError(413, 'size', 'Cette demande est trop lourde.'); }
    parts.push(value);
  }
  if (!size) return {};
  try { return JSON.parse(await new Blob(parts as BlobPart[]).text()); } catch { throw new ApiError(400, 'json', 'Demande illisible.'); }
}

export async function api(host: Host, request: Request, visitor: Visitor): Promise<Response> {
  const url = new URL(request.url), method = request.method, path = url.pathname.slice(4), origin = new URL(host.appUrl).origin, secure = origin.startsWith('https:');
  const cookieName = secure ? '__Host-mn' : 'mn', from = request.headers.get('origin');
  const store = path.startsWith('/public/') && !!from && host.storefronts.includes(from);
  const headers = new Headers({ 'cache-control': 'no-store' });
  if (store) { headers.set('access-control-allow-origin', from!); headers.set('vary', 'origin'); headers.set('access-control-allow-headers', 'content-type'); headers.set('access-control-allow-methods', 'GET, POST'); }
  if (method === 'OPTIONS') return new Response(null, { status: store ? 204 : 403, headers });
  const json = (status: number, data: unknown) => { headers.set('content-type', 'application/json; charset=utf-8'); return new Response(JSON.stringify(data), { status, headers }); };
  const limit = async (key: string, max: number, minutes: number) => { if (!(await host.allow(key, max, minutes))) throw new ApiError(429, 'slow', 'Trop d’essais. Attendez quelques minutes.'); };
  const sid = (request.headers.get('cookie') ?? '').split(/; */).find((c) => c.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1) || null;
  const signedIn = <T>(work: (ctx: Ctx, user: NonNullable<Awaited<ReturnType<typeof userOf>>>) => Promise<T>) => host.run(false, async (ctx) => {
    const user = await userOf(ctx, sid);
    if (!user) throw new ApiError(401, 'session', 'Connectez-vous pour continuer.');
    return { ok: true, value: await work(ctx, user) };
  });
  try {
    // A change must come from this site (or from the MOUNASABATI store for public forms), never from another page.
    if (method !== 'GET' && !store && from !== origin) throw new ApiError(403, 'origin', 'Demande refusée : elle ne vient pas de ce site.');
    for (const [re, max, minutes] of LIMITS) if (re.test(`${method} ${path}`)) await limit(`${re.source} ${visitor.ip}`, max, minutes);

    if (method === 'POST' && path === '/uploads') {
      const owner = await signedIn(async (_, user) => { if (user.role !== 'provider') throw new ApiError(401, 'session', 'Connectez-vous pour continuer.'); return user.provider_id!; });
      await limit(`upload ${owner}`, 200, 60);
      const use: Use = url.searchParams.get('use') === 'document' ? 'document' : 'media', length = request.headers.get('content-length');
      const size = length === null ? null : Number(length), file = await recognise(request.body, use, size);
      return json(200, { ...(await host.save(file, owner, use, size)), kind: file.kind });
    }
    const doc = method === 'GET' && /^\/documents\/([\w-]+)\/file$/.exec(path), bill = method === 'GET' && /^\/invoices\/([\w-]+)\/pdf$/.exec(path);
    if (doc || bill) {
      const found = await signedIn(async (ctx, user) => {
        const db = ctx.repo(user.role === 'admin' ? 'admin' : { provider: user.provider_id! }), id = (doc || bill || [])[1];
        if (doc) return { ref: (await db.find('documents', { id }))?.file_key };
        const invoice = await db.find('invoices', user.role === 'admin' ? { id, provider_id: url.searchParams.get('provider') ?? '' } : { id });
        return { invoice, provider: invoice && (await db.find('providers', { id: invoice.provider_id })) };
      });
      const file = found.ref && (await host.readPrivate(found.ref));
      if (file) { file.headers.set('cache-control', 'private, no-store'); file.headers.set('content-security-policy', "default-src 'none'; sandbox"); return file; }
      if (found.invoice && found.provider) {
        const pdf = invoicePdf(found.invoice, found.provider, { paid: 'Payée', due: 'À payer', offered: 'Offerte' }[found.invoice.status]);
        return new Response(pdf as BodyInit, { headers: { 'content-type': 'application/pdf', 'cache-control': 'private, no-store', 'content-disposition': `attachment; filename="facture-${found.invoice.number}.pdf"` } });
      }
      throw new ApiError(404, 'not_found', 'Élément introuvable.');
    }
    const body = method === 'GET' ? undefined : await readJson(request);
    const out = await host.run(method !== 'GET', async (ctx) => { const value = await handle(ctx, { method, path, query: Object.fromEntries(url.searchParams), body: structuredClone(body), sid, city: visitor.city.slice(0, 80) }); return { ok: value.status < 400, value }; });
    if (out.session !== undefined) headers.set('set-cookie', `${cookieName}=${out.session ?? ''}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${out.session ? SESSION_DAYS * 86_400 : 0}${secure ? '; Secure' : ''}`);
    if (out.status === 200 && method === 'GET' && path === '/public/providers') headers.set('cache-control', 'public, max-age=60');
    return json(out.status, out.data);
  } catch (e: any) {
    if (e instanceof ApiError) return json(e.status, { error: e.message, code: e.code, fields: e.fields });
    console.error('[api]', method, path, e);
    return json(500, { error: 'Un problème est survenu de notre côté. Réessayez dans un instant.', code: 'server', fields: {} });
  }
}

/** Headers of every answer. */
export function secureHeaders(r: Response, https: boolean) {
  const h = new Headers(r.headers);
  h.set('x-content-type-options', 'nosniff');
  h.set('referrer-policy', 'strict-origin-when-cross-origin');
  h.set('x-frame-options', 'SAMEORIGIN');
  if (https) h.set('strict-transport-security', 'max-age=31536000');
  return new Response(r.body, { status: r.status, headers: h });
}
/** Rules of the page: scripts, styles and pictures come only from this site and from `files` (where the hosting keeps them). */
export const pageRules = (files = '') => `default-src 'self'; script-src 'self'${files}; font-src 'self'${files}; img-src 'self' data: blob:${files}; media-src 'self' blob:${files}; style-src 'self' 'unsafe-inline'${files}; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'`;

/** Creates the first MOUNASABATI team account. Does nothing when a team account exists: a password changed in the site is never replaced. */
export async function firstAdmin(ctx: Ctx, address: string, password: string, name = 'Équipe MOUNASABATI') {
  const email = address.trim().toLowerCase(), db = ctx.repo('system');
  if (password.length < 12) return 'Compte équipe non créé : ADMIN_PASSWORD doit avoir 12 caractères au moins.';
  if (await db.count('users', { role: 'admin' })) return 'Compte équipe déjà en place.';
  if (await db.find('users', { email })) return 'Compte équipe non créé : cette adresse est celle d’un prestataire.';
  await db.insert('users', { email, name, password_hash: await ctx.hash(password), role: 'admin', created_at: ctx.now().toISOString() });
  return 'Compte équipe créé.';
}
