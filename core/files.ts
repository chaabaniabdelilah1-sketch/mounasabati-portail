import { ApiError } from './api.ts';

const MB = 1024 * 1024;
const TYPES: Record<string, { type: string; max: number }> = {
  jpg: { type: 'image/jpeg', max: 15 * MB }, png: { type: 'image/png', max: 15 * MB }, webp: { type: 'image/webp', max: 15 * MB }, gif: { type: 'image/gif', max: 15 * MB },
  mp4: { type: 'video/mp4', max: 100 * MB }, webm: { type: 'video/webm', max: 100 * MB }, pdf: { type: 'application/pdf', max: 10 * MB },
};
export const typeOf = (ext: string) => TYPES[ext].type;
export type Use = 'media' | 'document';
export interface Upload { ext: string; type: string; kind: 'image' | 'video'; /** The whole file. Fails above the size limit. */ parts(): AsyncGenerator<Uint8Array> }
export const join = (list: Uint8Array[]) => { const out = new Uint8Array(list.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of list) { out.set(p, at); at += p.length; } return out; };

/** The type comes from the first bytes of the file, never from its name or from what the browser says. */
export function sniff(b: Uint8Array): string | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (ascii(0, 8) === '\x89PNG\r\n\x1a\n') return 'png';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
  if (/^GIF8[79]a/.test(ascii(0, 6))) return 'gif';
  if (ascii(4, 8) === 'ftyp' && /^(isom|iso[2-9]|mp4[12]|avc1|M4V |MSNV|dash|qt  )/.test(ascii(8, 12))) return 'mp4';
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'webm';
  if (ascii(0, 5) === '%PDF-') return 'pdf';
  return null;
}

/** Reads just enough of an upload to recognise it, and refuses what the portal does not accept. */
export async function recognise(body: ReadableStream<Uint8Array> | null, use: Use, size: number | null): Promise<Upload> {
  const reader = body?.getReader();
  let head = new Uint8Array(0);
  while (reader && head.length < 16) { const { value, done } = await reader.read(); if (done) break; head = join([head, value]); }
  const ext = head.length < 16 ? null : sniff(head);
  if (!reader || head.length < 16) throw new ApiError(422, 'type', 'Ce fichier est vide ou illisible.');
  if (!ext || (use === 'document' ? !['jpg', 'png', 'pdf'].includes(ext) : ext === 'pdf')) {
    await reader.cancel().catch(() => {});
    throw new ApiError(422, 'type', use === 'document' ? 'Envoyez un fichier PDF, JPG ou PNG.' : 'Envoyez une photo JPG, PNG ou WebP, ou une vidéo MP4 ou WebM.');
  }
  const { type } = TYPES[ext], max = use === 'document' ? TYPES.pdf.max : TYPES[ext].max;
  const tooBig = () => new ApiError(413, 'size', `Ce fichier dépasse ${max / MB} Mo.`);
  if (size !== null && size > max) { await reader.cancel().catch(() => {}); throw tooBig(); }
  return {
    ext, type, kind: type.startsWith('video') ? 'video' : 'image',
    async *parts() {
      let total = head.length;
      yield head;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) return;
        if ((total += value.length) > max) { await reader.cancel().catch(() => {}); throw tooBig(); }
        yield value;
      }
    },
  };
}
