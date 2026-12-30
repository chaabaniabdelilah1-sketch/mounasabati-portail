import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import type pg from 'pg';
import nodemailer from 'nodemailer';
import { ApiError, type Ctx } from '../core/api.ts';
import { api, pageRules, secureHeaders, type Host } from '../core/web.ts';
import { Work } from './db.ts';
import { fileStore } from './files.ts';
import { listen } from './http.ts';
import { digest, hashPassword, newToken, verifyPassword } from './passwords.ts';

export interface Config { pool: pg.Pool; appUrl: string; uploads: string; web: string; smtp?: string; mailFrom?: string; storefronts?: string[]; trustProxy?: boolean | 'cloudflare'; mail?: Ctx['mail']; storeUrl?: string }

/** Attempts per key and per window, kept in memory (one server). */
function limiter() {
  const seen = new Map<string, { n: number; until: number }>();
  setInterval(() => { const now = Date.now(); for (const [k, v] of seen) if (v.until < now) seen.delete(k); }, 60_000).unref();
  return (key: string, max: number, minutes: number) => {
    const now = Date.now(), e = seen.get(key);
    if (!e || e.until < now) { seen.set(key, { n: 1, until: now + minutes * 60_000 }); return true; }
    return ++e.n <= max;
  };
}
const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.png': 'image/png', '.json': 'application/json' };

/** One request, one transaction. */
export async function transaction<T>(pool: pg.Pool, write: boolean, run: (work: Work) => Promise<{ ok: boolean; value: T }>): Promise<T> {
  const work = new Work(pool, write);
  let ok = false;
  try { const out = await run(work); ok = out.ok; await work.end(ok); return out.value; } catch (e: any) {
    if (e?.code === '23505') throw new ApiError(409, 'exists', 'Cette information existe déjà.');
    throw e;
  } finally { await work.end(ok).catch((e) => console.error('[db]', e.message)); }
}

export function createApp(cfg: Config) {
  const files = fileStore(cfg.uploads), origin = new URL(cfg.appUrl).origin, secure = origin.startsWith('https:'), appUrl = cfg.appUrl.replace(/\/$/, ''), storeUrl = cfg.storeUrl || (cfg.storefronts?.[0] ?? '');
  const transport = cfg.smtp ? nodemailer.createTransport(cfg.smtp, { connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 10_000 } as any) : null;
  const mail: Ctx['mail'] = cfg.mail ?? (async (to, subject, text) => {
    if (!transport) return false;
    try { await transport.sendMail({ from: cfg.mailFrom, to, subject: subject.replace(/[\r\n]+/g, ' '), text }); return true; } catch (e) { console.error('[mail]', (e as Error).message); return false; }
  });
  const host: Host = {
    appUrl, storeUrl, storefronts: cfg.storefronts ?? [], allow: limiter(), save: files.save, readPrivate: (ref) => files.read(ref, true),
    run: (write, work) => transaction(cfg.pool, write, (w) => work({ repo: (s) => w.repo(s), now: () => new Date(), hash: hashPassword, verify: verifyPassword, token: newToken, digest, mail, ownsFile: files.owns, removeFile: files.remove, appUrl, storeUrl })),
  };
  async function answer(request: Request, ip: string): Promise<Response> {
    const url = new URL(request.url), path = url.pathname;
    if (path.startsWith('/api/')) return api(host, request, { ip, city: cfg.trustProxy ? (request.headers.get('cf-ipcity') ?? '') : '' });
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405 });
    if (path === '/sante') { await cfg.pool.query('select 1'); return new Response('ok'); }
    if (path.startsWith('/fichiers/')) return (await files.read(path, false, request.headers.get('range'))) ?? new Response(null, { status: 404 });
    const wanted = normalize(decodeURIComponent(path)), hasExt = !!extname(wanted), body = await readFile(join(cfg.web, hasExt ? wanted : 'index.html')).catch(() => null);
    if (!body) return new Response(null, { status: 404 });
    return new Response(body, { headers: { 'content-type': hasExt ? (MIME[extname(wanted)] ?? 'application/octet-stream') : MIME['.html'], 'cache-control': wanted.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : hasExt ? 'public, max-age=3600' : 'no-cache', ...(hasExt ? {} : { 'content-security-policy': pageRules() }) } });
  }
  return listen(origin, async (request, raw) => {
    const ip = (cfg.trustProxy === 'cloudflare' && request.headers.get('cf-connecting-ip')) || (cfg.trustProxy && request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim()) || raw.socket.remoteAddress || '';
    return secureHeaders(await answer(request, ip), secure);
  });
}
