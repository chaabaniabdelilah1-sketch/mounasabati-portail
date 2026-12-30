// Stands in for Shopify's Admin API and its upload space, with the rules seen on the real one: compare-and-set, all or nothing, 25 values and 128 KB, files ready after a moment.
import { createHash, randomUUID } from 'node:crypto';

export const STORE = 'mn-test.myshopify.com', SHOP_ID = '12345678901', APP = 'gid://shopify/AppInstallation/1';
/** A few bytes that only start like a photo: Shopify cannot open them. */
const broken = (b: Buffer) => b.length <= 100 && b.subarray(1, 4).toString('latin1') !== 'PNG';
interface File { id: string; name: string; ready: number; bytes: Buffer; video: boolean; bad: boolean }

export function fakeShopify() {
  const fields = new Map<string, string>(), staged = new Map<string, Buffer>(), files = new Map<string, File>();
  const calls = { read: 0, save: 0, stale: 0, slowed: 0, tokens: 0 };
  let slow = 0, scopes = ['read_files', 'write_files'], next = 100;
  const hash = (v: string) => createHash('sha256').update(v).digest('hex');
  const cdn = (f: File) => (f.video ? `https://cdn.shopify.com/videos/c/vp/x/${f.id.split('/').at(-1)}.mp4` : `https://cdn.shopify.com/s/files/1/0123/4567/8901/files/${f.name}?v=17`);
  const view = (f: File) => ({ id: f.id, fileStatus: Date.now() < f.ready ? 'PROCESSING' : f.bad ? 'FAILED' : 'READY', filename: f.name, image: Date.now() < f.ready || f.bad ? null : { url: cdn(f) }, sources: Date.now() < f.ready ? [] : [{ url: cdn(f), format: 'mp4', height: 480 }], originalSource: null });

  function graphql(query: string, v: any): any {
    if (/^query (Read|Paper|App|Health)\b/.test(query)) {
      const out: any = { id: APP, accessScopes: scopes.map((handle) => ({ handle })) };
      const asked = [...query.matchAll(/(\w+): metafield\(namespace: "([^"]+)", key: "(\w+)"\)/g)];
      if (asked.length) calls.read++;
      for (const [, alias, ns, key] of asked) { const value = fields.get(`${ns}/${key}`); out[alias] = value === undefined ? null : { value, compareDigest: hash(value) }; }
      return { currentAppInstallation: out };
    }
    if (query.startsWith('mutation Save')) {
      calls.save++;
      const list = v.m as { ownerId: string; namespace: string; key: string; value: string; compareDigest?: string | null }[];
      const errors: { field: string[]; message: string; code: string }[] = [];
      if (list.length > 25) errors.push({ field: ['metafields'], message: 'too many', code: 'LESS_THAN_OR_EQUAL_TO' });
      if (Buffer.byteLength(JSON.stringify(v)) > 10 * 1024 * 1024) errors.push({ field: ['metafields'], message: 'payload', code: 'TOO_LONG' });
      list.forEach((m, i) => {
        const at = `${m.namespace}/${m.key}`, now = fields.get(at);
        JSON.parse(m.value);
        if (m.ownerId !== APP || m.namespace.length > 255 || Buffer.byteLength(m.value) > 128 * 1024) errors.push({ field: ['metafields', String(i)], message: 'invalid', code: 'INVALID' });
        if ('compareDigest' in m && (now === undefined ? null : hash(now)) !== m.compareDigest) { calls.stale++; errors.push({ field: ['metafields', String(i)], message: 'stale', code: 'STALE_OBJECT' }); }
      });
      if (!errors.length) for (const m of list) fields.set(`${m.namespace}/${m.key}`, m.value);
      return { metafieldsSet: { metafields: errors.length ? [] : list.map((m) => ({ key: m.key })), userErrors: errors } };
    }
    if (query.startsWith('mutation Drop')) { for (const m of v.m) fields.delete(`${m.namespace}/${m.key}`); return { metafieldsDelete: { deletedMetafields: v.m, userErrors: [] } }; }
    if (query.startsWith('query Shop')) return { shop: { id: `gid://shopify/Shop/${SHOP_ID}` } };
    if (query.startsWith('mutation Stage')) {
      const { filename, fileSize, resource } = v.i[0], key = `tmp/${randomUUID()}/${filename}`;
      return { stagedUploadsCreate: { stagedTargets: [{ url: 'https://envoi.example/', resourceUrl: `https://envoi.example/${key}`, parameters: [{ name: 'key', value: key }, { name: 'policy', value: `${resource}:${fileSize}` }] }], userErrors: [] } };
    }
    if (query.startsWith('mutation Keep')) {
      const { originalSource, contentType } = v.f[0], bytes = staged.get(originalSource);
      if (!bytes) return { fileCreate: { files: [], userErrors: [{ field: ['files'], message: 'missing', code: 'INVALID' }] } };
      const video = contentType === 'VIDEO', id = `gid://shopify/${video ? 'Video' : 'MediaImage'}/${++next}`;
      files.set(id, { id, name: originalSource.split('/').at(-1), ready: Date.now() + (video ? 800 : 350), bytes, video, bad: !video && broken(bytes) });
      return { fileCreate: { files: [{ id }], userErrors: [] } };
    }
    if (/^query (Ready|Film)\b/.test(query)) { const f = files.get(v.id); return { node: f ? view(f) : null }; }
    if (query.startsWith('query Find')) return { files: { nodes: [...files.values()].filter((f) => v.q === `filename:'${f.name}'`).map(view) } };
    if (query.startsWith('mutation Erase')) { v.ids.forEach((id: string) => files.delete(id)); return { fileDelete: { deletedFileIds: v.ids, userErrors: [] } }; }
    throw new Error(`Unknown operation: ${query.slice(0, 60)}`);
  }

  /** Answers for Shopify; anything else is not for it. */
  async function answer(request: Request): Promise<Response | null> {
    const url = new URL(request.url);
    if (url.hostname === 'envoi.example') {
      const raw = Buffer.from(await request.arrayBuffer()), form = await new Response(raw, { headers: { 'content-type': request.headers.get('content-type')! } }).formData();
      const file = Buffer.from(await (form.get('file') as Blob).arrayBuffer()), [, size] = String(form.get('policy')).split(':');
      if (Number(size) !== file.length) return new Response('size', { status: 400 });
      staged.set(`https://envoi.example/${form.get('key')}`, file);
      return new Response(null, { status: 201 });
    }
    if (url.hostname !== STORE) return null;
    if (url.pathname === '/admin/oauth/access_token') {
      const body = new URLSearchParams(await request.text());
      if (body.get('grant_type') !== 'client_credentials' || body.get('client_id') !== 'id-test' || body.get('client_secret') !== 'cle-test') return Response.json({ error: 'invalid_client' }, { status: 401 });
      calls.tokens++;
      return Response.json({ access_token: 'jeton', expires_in: 86399, scope: scopes.join(',') });
    }
    if (request.headers.get('x-shopify-access-token') !== 'jeton') return Response.json({ errors: '[API] Invalid API key or access token' }, { status: 401 });
    if (slow > 0) { slow--; calls.slowed++; return Response.json({ errors: [{ message: 'Throttled', extensions: { code: 'THROTTLED' } }] }); }
    const { query, variables } = (await request.json()) as { query: string; variables: unknown };
    await new Promise((r) => setTimeout(r, 2 + Math.random() * 6));
    return Response.json({ data: graphql(query, variables) });
  }
  return { answer, fields, files, staged, calls, slowDown: (n: number) => { slow = n; }, grant: (s: string[]) => { scopes = s; } };
}
