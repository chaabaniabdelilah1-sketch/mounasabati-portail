import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, normalize } from 'node:path';
import type pg from 'pg';
import nodemailer from 'nodemailer';
import { ApiError, handle, SESSION_DAYS, userOf, type Ctx } from '../core/api.ts';
import { invoicePdf } from '../core/pdf.ts';
import { Work } from './db.ts';
import { fileStore } from './files.ts';

export interface Config { pool: pg.Pool; appUrl: string; uploads: string; web: string; smtp?: string; mailFrom?: string; storefronts?: string[]; trustProxy?: boolean | 'cloudflare'; mail?: Ctx['mail']; storeUrl?: string }

// ---------- passwords and tokens ----------
const COST = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const derive = (password: string, salt: Buffer) => new Promise<Buffer>((ok, ko) => scrypt(password.normalize('NFKC'), salt, 32, COST, (e, k) => (e ? ko(e) : ok(k))));
export const hashPassword = async (password: string) => { const salt = randomBytes(16); return `scrypt$${salt.toString('base64url')}$${(await derive(password, salt)).toString('base64url')}`; };
const verifyPassword = async (password: string, stored: string) => {
  const [, salt, key] = stored.split('$');
  const got = await derive(password, salt ? Buffer.from(salt, 'base64url') : Buffer.alloc(16));
  return !!key && timingSafeEqual(got, Buffer.from(key, 'base64url'));
};
const sha = (s: string) => createHash('sha256').update(s).digest('hex');

/** Attempts per key and per window, kept in memory (one server). */
function limiter() {
  const seen = new Map<string, { n: number; until: number }>();
  setInterval(() => { const now = Date.now(); for (const [k, v] of seen) if (v.until < now) seen.delete(k); }, 60_000).unref();
  return (key: string, max: number, minutes: number) => {
    const now = Date.now(), e = seen.get(key);
    if (!e || e.until < now) { seen.set(key, { n: 1, until: now + minutes * 60_000 }); return; }
    if (++e.n > max) throw new ApiError(429, 'slow', 'Trop d’essais. Attendez quelques minutes.');
  };
}
const LIMITS: [RegExp, number, number][] = [[/^POST \/auth\/login$/, 20, 15], [/^POST \/auth\/signup$/, 6, 60], [/^POST \/auth\/(forgot|reset)$/, 6, 60], [/^POST \/public\/providers\/[^/]+\/inquiries$/, 8, 60], [/^POST \/public\/inquiries\//, 30, 60], [/^POST \/public\/providers\/[^/]+\/events$/, 120, 5]];

async function readJson(req: IncomingMessage) {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const c of req as AsyncIterable<Buffer>) { size += c.length; if (size > 1024 * 1024) throw new ApiError(413, 'size', 'Cette demande est trop lourde.'); parts.push(c); }
  if (!size) return {};
  try { return JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { throw new ApiError(400, 'json', 'Demande illisible.'); }
}
const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.png': 'image/png', '.json': 'application/json' };

export function createApp(cfg: Config) {
  const files = fileStore(cfg.uploads), limit = limiter(), origin = new URL(cfg.appUrl).origin, secure = origin.startsWith('https:');
  const cookieName = secure ? '__Host-mn' : 'mn';
  const transport = cfg.smtp ? nodemailer.createTransport(cfg.smtp, { connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 10_000 } as any) : null;
  const mail: Ctx['mail'] = cfg.mail ?? (async (to, subject, text) => {
    if (!transport) return false;
    try { await transport.sendMail({ from: cfg.mailFrom, to, subject: subject.replace(/[\r\n]+/g, ' '), text }); return true; } catch (e) { console.error('[mail]', (e as Error).message); return false; }
  });
  const context = (work: Work): Ctx => ({ repo: (s) => work.repo(s), now: () => new Date(), hash: hashPassword, verify: verifyPassword, token: () => randomBytes(32).toString('base64url'), digest: async (t) => sha(t), mail, ownsFile: files.owns, removeFile: files.remove, appUrl: cfg.appUrl.replace(/\/$/, ''), storeUrl: cfg.storeUrl ?? cfg.storefronts?.[0] ?? '' });
  const cookie = (v: string, age: number) => `${cookieName}=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure ? '; Secure' : ''}`;

  async function api(req: IncomingMessage, res: ServerResponse, url: URL) {
    const method = req.method ?? 'GET', path = url.pathname.slice(4), isPublic = path.startsWith('/public/');
    const ip = (cfg.trustProxy === 'cloudflare' && String(req.headers['cf-connecting-ip'] ?? '')) || (cfg.trustProxy && String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1)?.trim()) || req.socket.remoteAddress || '';
    const sid = Object.fromEntries((req.headers.cookie ?? '').split(/; */).map((c) => c.split('=') as [string, string]))[cookieName] || null;
    const json = (status: number, data: unknown) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': status === 200 && path === '/public/providers' ? 'public, max-age=60' : 'no-store' }).end(JSON.stringify(data)); };
    const from = req.headers.origin;
    const store = isPublic && !!from && !!cfg.storefronts?.includes(from);
    if (store) { res.setHeader('access-control-allow-origin', from!); res.setHeader('vary', 'origin'); res.setHeader('access-control-allow-headers', 'content-type'); res.setHeader('access-control-allow-methods', 'GET, POST'); }
    if (method === 'OPTIONS') return void res.writeHead(store ? 204 : 403).end();
    const work = new Work(cfg.pool, method !== 'GET');
    let done = false;
    try {
      // A change must come from this site (or from the MOUNASABATI store for public forms), never from another page.
      if (method !== 'GET' && !store && from !== origin) throw new ApiError(403, 'origin', 'Demande refusée : elle ne vient pas de ce site.');
      for (const [re, max, minutes] of LIMITS) if (re.test(`${method} ${path}`)) limit(`${re.source} ${ip}`, max, minutes);
      const ctx = context(work);
      if (method === 'POST' && path === '/uploads') {
        const user = await userOf(ctx, sid);
        if (user?.role !== 'provider') throw new ApiError(401, 'session', 'Connectez-vous pour continuer.');
        await work.end(true); // Do not hold a database connection during a long upload.
        limit(`upload ${user.provider_id}`, 200, 60);
        const saved = await files.save(req, user.provider_id!, url.searchParams.get('use') === 'document' ? 'document' : 'media');
        done = true;
        return json(200, saved);
      }
      const doc = method === 'GET' && /^\/documents\/([\w-]+)\/file$/.exec(path), bill = method === 'GET' && /^\/invoices\/([\w-]+)\/pdf$/.exec(path);
      if (doc || bill) {
        const user = await userOf(ctx, sid);
        if (!user) throw new ApiError(401, 'session', 'Connectez-vous pour continuer.');
        const db = ctx.repo(user.role === 'admin' ? 'admin' : { provider: user.provider_id! });
        if (doc) {
          const row = await db.find('documents', { id: doc[1] });
          await work.end(true);
          if (row && (await files.send(req, res, row.file_key, true))) { done = true; return; }
        } else if (bill) {
          const row = await db.find('invoices', { id: bill[1] }), provider = row && (await db.find('providers', { id: row.provider_id }));
          if (row && provider) {
            done = true;
            const pdf = invoicePdf(row, provider, { paid: 'Payée', due: 'À payer', offered: 'Offerte' }[row.status]);
            return void res.writeHead(200, { 'content-type': 'application/pdf', 'content-length': pdf.length, 'cache-control': 'private, no-store', 'content-disposition': `attachment; filename="facture-${row.number}.pdf"` }).end(pdf);
          }
        }
        throw new ApiError(404, 'not_found', 'Élément introuvable.');
      }
      const body = method === 'GET' ? undefined : await readJson(req);
      const out = await handle(ctx, { method, path, query: Object.fromEntries(url.searchParams), body, sid, city: cfg.trustProxy ? String(req.headers['cf-ipcity'] ?? '').slice(0, 80) : '' });
      await work.end(out.status < 400);
      done = true;
      if (out.session !== undefined) res.setHeader('set-cookie', out.session ? cookie(out.session, SESSION_DAYS * 86_400) : cookie('', 0));
      json(out.status, out.data);
    } catch (e: any) {
      if (res.headersSent) return void res.destroy();
      if (e instanceof ApiError) return json(e.status, { error: e.message, code: e.code, fields: e.fields });
      if (e?.code === '23505') return json(409, { error: 'Cette information existe déjà.', code: 'exists', fields: {} });
      console.error('[api]', method, path, e);
      json(500, { error: 'Un problème est survenu de notre côté. Réessayez dans un instant.', code: 'server', fields: {} });
    } finally { await work.end(done).catch((e) => console.error('[db]', e.message)); }
  }

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', origin);
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('referrer-policy', 'strict-origin-when-cross-origin');
    res.setHeader('x-frame-options', 'SAMEORIGIN');
    if (secure) res.setHeader('strict-transport-security', 'max-age=31536000');
    try {
      if (url.pathname.startsWith('/api/')) return await api(req, res, url);
      if (req.method !== 'GET' && req.method !== 'HEAD') return void res.writeHead(405).end();
      if (url.pathname === '/sante') { await cfg.pool.query('select 1'); return void res.writeHead(200).end('ok'); }
      if (url.pathname.startsWith('/fichiers/')) { if (!(await files.send(req, res, url.pathname, false))) res.writeHead(404).end(); return; }
      const wanted = normalize(decodeURIComponent(url.pathname)), hasExt = !!extname(wanted);
      const body = await readFile(join(cfg.web, hasExt ? wanted : 'index.html')).catch(() => null);
      if (!body) return void res.writeHead(404).end();
      res.setHeader('content-type', hasExt ? (MIME[extname(wanted)] ?? 'application/octet-stream') : MIME['.html']);
      res.setHeader('cache-control', wanted.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : hasExt ? 'public, max-age=3600' : 'no-cache');
      if (!hasExt) res.setHeader('content-security-policy', "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'");
      res.writeHead(200).end(req.method === 'HEAD' ? undefined : body);
    } catch (e) { console.error('[http]', e); if (!res.headersSent) res.writeHead(500); res.end(); }
  });
  server.requestTimeout = 10 * 60_000;
  return server;
}
