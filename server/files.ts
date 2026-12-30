import { randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { typeOf, type Upload, type Use } from '../core/files.ts';

const PUBLIC = /^\/fichiers\/([\w-]+)\/([\w-]+)\.(jpg|png|webp|gif|mp4|webm)$/;
const PRIVATE = /^prive\/([\w-]+)\/([\w-]+)\.(jpg|png|pdf)$/;

/** Files on the disk of the server. */
export function fileStore(root: string) {
  const locate = (ref: string) => {
    const m = PUBLIC.exec(ref) ?? PRIVATE.exec(ref);
    return m && { path: join(root, ref.startsWith('/') ? 'public' : 'prive', m[1], `${m[2]}.${m[3]}`), owner: m[1], type: typeOf(m[3]) };
  };
  return {
    /** Files of the demo gallery are shipped with the site and may be reused by anyone. */
    owns: (ref: string, provider: string) => /^\/demo\/[\w-]+\.jpg$/.test(ref) || locate(ref)?.owner === provider,
    async remove(ref: string) { const f = locate(ref); if (f) await rm(f.path, { force: true }); },
    async save(file: Upload, provider: string, use: Use) {
      const folder = join(root, use === 'document' ? 'prive' : 'public', provider), id = randomUUID(), temp = join(folder, `${id}.part`);
      await mkdir(folder, { recursive: true, mode: 0o750 });
      try {
        await pipeline(file.parts(), createWriteStream(temp, { mode: 0o640 }));
        const { size } = await stat(temp);
        await rename(temp, join(folder, `${id}.${file.ext}`));
        return { ref: use === 'document' ? `prive/${provider}/${id}.${file.ext}` : `/fichiers/${provider}/${id}.${file.ext}`, size };
      } catch (e) { await rm(temp, { force: true }); throw e; }
    },
    async read(ref: string, isPrivate: boolean, range: string | null = null): Promise<Response | null> {
      const f = locate(ref), info = f && (await stat(f.path).catch(() => null));
      if (!f || !info || PRIVATE.test(ref) !== isPrivate) return null;
      const headers = new Headers({ 'content-type': f.type, 'content-security-policy': "default-src 'none'; sandbox", 'cache-control': isPrivate ? 'private, no-store' : 'public, max-age=31536000, immutable', 'accept-ranges': 'bytes' });
      const wanted = /^bytes=(\d+)-(\d*)$/.exec(range ?? ''), start = wanted ? Number(wanted[1]) : 0, end = wanted?.[2] ? Math.min(Number(wanted[2]), info.size - 1) : info.size - 1;
      if (wanted && start > end) { headers.set('content-range', `bytes */${info.size}`); return new Response(null, { status: 416, headers }); }
      headers.set('content-length', String(end - start + 1));
      if (wanted) headers.set('content-range', `bytes ${start}-${end}/${info.size}`);
      return new Response(Readable.toWeb(createReadStream(f.path, { start, end })) as BodyInit, { status: wanted ? 206 : 200, headers });
    },
  };
}
