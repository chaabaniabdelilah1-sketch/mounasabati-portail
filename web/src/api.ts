import { useCallback, useEffect, useRef, useState } from 'react';
import { transport } from '#transport';

export interface Transport {
  demo: boolean;
  call(method: string, path: string, body?: unknown): Promise<{ status: number; data: any }>;
  upload(file: Blob, use: 'media' | 'document', progress?: (part: number) => void): Promise<{ status: number; data: any }>;
  open(path: string): void | Promise<void>;
}
export const DEMO_MODE = transport.demo;
export class Failure extends Error { constructor(message: string, public code = '', public fields: Record<string, string> = {}, public status = 0) { super(message); } }

let onSignedOut = () => {};
export const whenSignedOut = (f: () => void) => { onSignedOut = f; };
const read = (r: { status: number; data: any }) => {
  if (r.status < 400) return r.data;
  if (r.data?.code === 'session') onSignedOut();
  throw new Failure(r.data?.error ?? 'Un problème est survenu de notre côté. Réessayez dans un instant.', r.data?.code, r.data?.fields, r.status);
};
const offline = () => { throw new Failure('Pas de connexion. Vérifiez votre réseau et réessayez.', 'network'); };
export const api = async <T = any>(method: string, path: string, body?: unknown): Promise<T> => read(await transport.call(method, path, body).catch(offline));
export const openFile = (path: string) => transport.open(path);
export const src = (ref: string) => (ref.startsWith('/demo/') ? import.meta.env.BASE_URL + ref.slice(1) : ref);

/** Photos are made web-ready in the browser (up to 4K). This also removes the location stored in phone photos. */
async function prepare(file: File, use: 'media' | 'document'): Promise<Blob> {
  if (!file.type.startsWith('image/') || (use === 'media' && file.type === 'image/gif')) return file;
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Failure('Cette photo ne s’ouvre pas. Envoyez-la en JPG ou PNG.');
  const scale = Math.min(1, 3840 / Math.max(bitmap.width, bitmap.height)), canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((ok) => canvas.toBlob((b) => ok(b ?? file), use === 'media' && (file.type === 'image/png' || file.type === 'image/webp') ? 'image/webp' : 'image/jpeg', 0.9));
}
export async function upload(file: File, use: 'media' | 'document' = 'media', progress?: (part: number) => void): Promise<{ ref: string; size: number; kind: 'image' | 'video' }> {
  if (use === 'media' && !/^(image|video)\//.test(file.type)) throw new Failure('Envoyez une photo JPG, PNG ou WebP, ou une vidéo MP4 ou WebM.');
  if (file.size > (file.type.startsWith('video') ? 100 : file.type.startsWith('image/') ? 40 : 10) * 1024 * 1024) throw new Failure('Ce fichier est trop lourd.');
  return read(await transport.upload(await prepare(file, use), use, progress).catch(offline));
}

/** Loads a path, keeps the last answer while it reloads. */
export function useLoad<T = any>(path: string) {
  const [state, set] = useState<{ data: T | null; error: Failure | null }>({ data: null, error: null });
  const latest = useRef(0);
  const reload = useCallback(async () => {
    const mine = ++latest.current;
    try { const data = await api<T>('GET', path); if (mine === latest.current) set({ data, error: null }); } catch (error) { if (mine === latest.current) set((s) => ({ data: s.data, error: error as Failure })); }
  }, [path]);
  useEffect(() => { void reload(); }, [reload]);
  return { ...state, reload, set: (data: T) => set({ data, error: null }) };
}
