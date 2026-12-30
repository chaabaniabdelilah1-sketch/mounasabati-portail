import { randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { ApiError } from '../core/api.ts';

const MB = 1024 * 1024;
export const LIMITS = { image: 15 * MB, video: 100 * MB, document: 10 * MB };
export const TYPES: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', mp4: 'video/mp4', webm: 'video/webm', pdf: 'application/pdf' };

/** The type comes from the first bytes of the file, never from its name or from what the browser says. */
export function sniff(b: Buffer): string | null {
  const ascii = (from: number, to: number) => b.subarray(from, to).toString('latin1');
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (ascii(0, 8) === '\x89PNG\r\n\x1a\n') return 'png';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
  if (/^GIF8[79]a/.test(ascii(0, 6))) return 'gif';
  if (ascii(4, 8) === 'ftyp' && /^(isom|iso[2-9]|mp4[12]|avc1|M4V |MSNV|dash|qt  )/.test(ascii(8, 12))) return 'mp4';
  if (b.readUInt32BE(0) === 0x1a45dfa3) return 'webm';
  if (ascii(0, 5) === '%PDF-') return 'pdf';
  return null;
}
const PUBLIC = /^\/fichiers\/([\w-]+)\/([\w-]+)\.(jpg|png|webp|gif|mp4|webm)$/;
const PRIVATE = /^prive\/([\w-]+)\/([\w-]+)\.(jpg|png|pdf)$/;

export function fileStore(root: string) {
  const locate = (ref: string) => {
    const m = PUBLIC.exec(ref) ?? PRIVATE.exec(ref);
    return m && { path: join(root, ref.startsWith('/') ? 'public' : 'prive', m[1], `${m[2]}.${m[3]}`), owner: m[1], type: TYPES[m[3]] };
  };
  return {
    /** Files of the demo gallery are shipped with the site and may be reused by anyone. */
    owns: (ref: string, provider: string) => /^\/demo\/[\w-]+\.jpg$/.test(ref) || locate(ref)?.owner === provider,
    async remove(ref: string) { const f = locate(ref); if (f) await rm(f.path, { force: true }); },
    async save(req: IncomingMessage, provider: string, use: 'media' | 'document') {
      const folder = join(root, use === 'document' ? 'prive' : 'public', provider), id = randomUUID(), temp = join(folder, `${id}.part`);
      await mkdir(folder, { recursive: true, mode: 0o750 });
      const out = createWriteStream(temp, { mode: 0o640 });
      let size = 0, head = Buffer.alloc(0), ext: string | null = null, limit = 0;
      try {
        for await (const chunk of req as AsyncIterable<Buffer>) {
          size += chunk.length;
          if (!ext) {
            head = Buffer.concat([head, chunk]);
            if (head.length >= 16) {
              ext = sniff(head);
              if (!ext || (use === 'document' ? !['jpg', 'png', 'pdf'].includes(ext) : ext === 'pdf')) throw new ApiError(422, 'type', use === 'document' ? 'Envoyez un fichier PDF, JPG ou PNG.' : 'Envoyez une photo JPG, PNG ou WebP, ou une vidéo MP4 ou WebM.');
              limit = use === 'document' ? LIMITS.document : TYPES[ext].startsWith('video') ? LIMITS.video : LIMITS.image;
            }
          }
          if (limit && size > limit) throw new ApiError(413, 'size', `Ce fichier dépasse ${limit / MB} Mo.`);
          if (!out.write(chunk)) await new Promise((r) => out.once('drain', r));
        }
        await new Promise<void>((ok, ko) => { out.once('error', ko); out.end(ok); });
        if (!ext) throw new ApiError(422, 'type', 'Ce fichier est vide ou illisible.');
        await rename(temp, join(folder, `${id}.${ext}`));
      } catch (e) { out.destroy(); await rm(temp, { force: true }); throw e; }
      return { ref: use === 'document' ? `prive/${provider}/${id}.${ext}` : `/fichiers/${provider}/${id}.${ext}`, size, kind: TYPES[ext].startsWith('video') ? 'video' : 'image' };
    },
    async send(req: IncomingMessage, res: ServerResponse, ref: string, isPrivate: boolean) {
      const f = locate(ref), info = f && (await stat(f.path).catch(() => null));
      if (!f || !info || PRIVATE.test(ref) !== isPrivate) return false;
      res.setHeader('content-type', f.type);
      res.setHeader('x-content-type-options', 'nosniff');
      res.setHeader('content-security-policy', "default-src 'none'; sandbox");
      res.setHeader('cache-control', isPrivate ? 'private, no-store' : 'public, max-age=31536000, immutable');
      res.setHeader('accept-ranges', 'bytes');
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
      const start = range ? Number(range[1]) : 0, end = range?.[2] ? Math.min(Number(range[2]), info.size - 1) : info.size - 1;
      if (range && start > end) { res.writeHead(416, { 'content-range': `bytes */${info.size}` }).end(); return true; }
      res.writeHead(range ? 206 : 200, { 'content-length': end - start + 1, ...(range ? { 'content-range': `bytes ${start}-${end}/${info.size}` } : {}) });
      if (req.method === 'HEAD') res.end(); else createReadStream(f.path, { start, end }).on('error', () => res.destroy()).pipe(res);
      return true;
    },
  };
}
