// Photos and videos go to the store's Files (served by Shopify's fast network). Verification papers never do: they stay in private metafields.
import { ApiError } from '../core/api.ts';
import { join, typeOf, type Upload, type Use } from '../core/files.ts';
import { refused, type Shopify } from './admin-api.ts';
import { BATCH, PART, SAVE, type Piece } from './data.ts';
import { fromBase64, toBase64 } from './secrets.ts';

const CDN = 'https://cdn.shopify.com', UUID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const IMAGE = new RegExp(`^${CDN}/s/files/1/([\\d/]+)/files/mn-(${UUID})-(${UUID})\\.(?:jpg|png|webp|gif)(?:\\?v=\\d+)?$`);
const VIDEO = new RegExp(`^/videos/(${UUID})/(${UUID})-(\\d+)\\.(?:mp4|webm)$`);
const PRIVATE = new RegExp(`^prive/(${UUID})/(${UUID})\\.(jpg|png|pdf)$`);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** 12345678901 → 0123/4567/8901, the store's folder on Shopify's network. */
export const folder = (shopId: string) => shopId.padStart(shopId.length > 8 ? 12 : 8, '0').replace(/(\d{4})(?=\d)/g, '$1/');

export function fileStore(shopify: Shopify) {
  let shop: Promise<string> | null = null;
  /** The store's own number, from which its folder is known. */
  const storeFolder = () => (shop ??= shopify.ask('query Shop { shop { id } }').then((r) => folder(r.shop.id.split('/').at(-1)!)).catch((e) => { shop = null; throw e; }));

  async function sendPublic(file: Upload, provider: string, size: number | null) {
    if (!size) throw new ApiError(411, 'size', 'Ce fichier est vide ou illisible.');
    const id = crypto.randomUUID(), filename = `mn-${provider}-${id}.${file.ext}`, video = file.kind === 'video';
    const { stagedTargets, userErrors } = (await shopify.ask('mutation Stage($i: [StagedUploadInput!]!) { stagedUploadsCreate(input: $i) { stagedTargets { url resourceUrl parameters { name value } } userErrors { field message } } }', { i: [{ resource: video ? 'VIDEO' : 'IMAGE', filename, mimeType: file.type, fileSize: String(size), httpMethod: 'POST' }] })).stagedUploadsCreate;
    refused('envoi du fichier', userErrors);
    const target = stagedTargets[0] as { url: string; resourceUrl: string; parameters: { name: string; value: string }[] };

    // The file passes through without being kept in memory: a video can weigh 100 MB.
    const edge = `mn${id.replace(/-/g, '')}`, text = new TextEncoder();
    const before = text.encode(`${target.parameters.map((p) => `--${edge}\r\nContent-Disposition: form-data; name="${p.name}"\r\n\r\n${p.value}\r\n`).join('')}--${edge}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${file.type}\r\n\r\n`), after = text.encode(`\r\n--${edge}--\r\n`);
    const Fixed = (globalThis as any).FixedLengthStream as (new (n: number) => TransformStream<Uint8Array, Uint8Array>) | undefined;
    const pipe = Fixed ? new Fixed(before.length + size + after.length) : new TransformStream<Uint8Array, Uint8Array>();
    let broken: unknown = null;
    const filling = (async () => {
      const w = pipe.writable.getWriter();
      try { await w.write(before); for await (const part of file.parts()) await w.write(part); await w.write(after); await w.close(); } catch (e) { broken = e; await w.abort(e).catch(() => {}); }
    })();
    const sent = await fetch(target.url, { method: 'POST', headers: { 'content-type': `multipart/form-data; boundary=${edge}` }, body: pipe.readable, duplex: 'half' } as RequestInit).catch((e) => { broken ??= e; return null; });
    await filling;
    if (!sent?.ok) throw broken instanceof ApiError ? broken : new Error(`Envoi refusé par Shopify (${sent?.status ?? broken})`);

    const made = (await shopify.ask('mutation Keep($f: [FileCreateInput!]!) { fileCreate(files: $f) { files { id } userErrors { field message code } } }', { f: [{ contentType: video ? 'VIDEO' : 'IMAGE', originalSource: target.resourceUrl, alt: '' }] })).fileCreate;
    refused('fichier', made.userErrors);
    const gid = made.files[0].id as string;
    // Shopify prepares a video for a minute or two; its address in the portal is known right away.
    if (video) return `/videos/${provider}/${id}-${gid.split('/').at(-1)}.${file.ext}`;
    for (let turn = 0; turn < 40; turn++) {
      await wait(turn < 6 ? 300 : 700);
      const now = (await shopify.ask('query Ready($id: ID!) { node(id: $id) { ... on MediaImage { fileStatus image { url } } } }', { id: gid })).node;
      if (now?.fileStatus === 'READY' && now.image?.url) return now.image.url as string;
      if (now?.fileStatus === 'FAILED') { await erase(gid); throw new ApiError(422, 'type', 'Cette photo ne s’ouvre pas. Envoyez-la en JPG ou PNG.'); }
    }
    await erase(gid);
    throw new Error('Shopify n’a pas préparé la photo à temps.');
  }
  const erase = async (gid: string) => { refused('suppression', (await shopify.ask('mutation Erase($ids: [ID!]!) { fileDelete(fileIds: $ids) { deletedFileIds userErrors { field message code } } }', { ids: [gid] })).fileDelete.userErrors); };

  // --- verification papers ---
  const drawer = (id: string) => `mn-prive-${id}`;
  async function keepPrivate(file: Upload, provider: string) {
    const all: Uint8Array[] = [];
    for await (const p of file.parts()) all.push(p);
    const id = crypto.randomUUID(), text = toBase64(join(all)), n = Math.ceil(text.length / PART);
    const ownerId = (await shopify.ask('query App { currentAppInstallation { id } }')).currentAppInstallation.id;
    const pieces: Piece[] = Array.from({ length: n }, (_, p) => ({ ownerId, namespace: drawer(id), key: `p${p}`, type: 'json', value: JSON.stringify({ ...(p ? {} : { n }), d: text.slice(p * PART, (p + 1) * PART) }) }));
    // The first part says how many there are. It is saved last, so a file cut off half-way can never be opened.
    for (let end = n; end > 0; end -= BATCH) refused('document', (await shopify.ask(SAVE, { m: pieces.slice(Math.max(0, end - BATCH), end) })).metafieldsSet.userErrors);
    return `prive/${provider}/${id}.${file.ext}`;
  }
  async function parts(id: string, from: number, to: number): Promise<{ n?: number; d: string }[]> {
    const got = (await shopify.ask(`query Paper { currentAppInstallation { ${Array.from({ length: to - from }, (_, i) => `p${from + i}: metafield(namespace: "${drawer(id)}", key: "p${from + i}") { value }`).join(' ')} } }`)).currentAppInstallation;
    return Array.from({ length: to - from }, (_, i) => got[`p${from + i}`] && JSON.parse(got[`p${from + i}`].value));
  }

  return {
    /** Must be called before `owns`. */
    ready: storeFolder,
    /** Pictures of the demo gallery are shipped with the site and may be reused by anyone. */
    owns: (home: string) => (ref: string, provider: string) => {
      const image = IMAGE.exec(ref);
      return /^\/demo\/[\w-]+\.jpg$/.test(ref) || (image ? image[1] === home && image[2] === provider : (VIDEO.exec(ref) ?? PRIVATE.exec(ref))?.[1] === provider);
    },
    async save(file: Upload, provider: string, use: Use, size: number | null) { return { ref: use === 'document' ? await keepPrivate(file, provider) : await sendPublic(file, provider, size), size: size ?? 0 }; },
    async remove(ref: string) {
      const paper = PRIVATE.exec(ref), video = VIDEO.exec(ref), image = IMAGE.exec(ref);
      if (paper) {
        const n = (await parts(paper[2], 0, 1))[0]?.n;
        if (!n) return;
        const ownerId = (await shopify.ask('query App { currentAppInstallation { id } }')).currentAppInstallation.id;
        refused('document', (await shopify.ask('mutation Drop($m: [MetafieldIdentifierInput!]!) { metafieldsDelete(metafields: $m) { deletedMetafields { key } userErrors { field message } } }', { m: Array.from({ length: n }, (_, p) => ({ ownerId, namespace: drawer(paper[2]), key: `p${p}` })) })).metafieldsDelete.userErrors);
      } else if (video) await erase(`gid://shopify/Video/${video[3]}`);
      else if (image) {
        const name = ref.split('/').at(-1)!.split('?')[0];
        const found = (await shopify.ask('query Find($q: String!) { files(first: 5, query: $q) { nodes { id ... on MediaImage { image { url } } } } }', { q: `filename:'${name}'` })).files.nodes as { id: string; image?: { url: string } }[];
        const same = found.find((f) => f.image?.url.split('?')[0].endsWith(`/${name}`));
        if (same) await erase(same.id);
      }
    },
    async readPrivate(ref: string): Promise<Response | null> {
      const m = PRIVATE.exec(ref), first = m && (await parts(m[2], 0, 1))[0];
      if (!m || !first?.n) return null;
      const groups = Array.from({ length: Math.ceil((first.n - 1) / BATCH) }, (_, g) => parts(m[2], 1 + g * BATCH, Math.min(first.n!, 1 + (g + 1) * BATCH)));
      const text = [first, ...(await Promise.all(groups)).flat()].map((p) => p.d);
      // Each part is a whole number of base64 groups, so it can be decoded alone.
      return new Response(join(text.map(fromBase64)) as BodyInit, { headers: { 'content-type': typeOf(m[3]) } });
    },
    /** Where Shopify plays a video, or null while it is being prepared. */
    async video(path: string): Promise<{ url: string | null } | null> {
      const m = VIDEO.exec(path);
      if (!m) return null;
      const v = (await shopify.ask('query Film($id: ID!) { node(id: $id) { ... on Video { filename sources { url format height } originalSource { url } } } }', { id: `gid://shopify/Video/${m[3]}` })).node;
      if (!v?.filename?.startsWith(`mn-${m[1]}-${m[2]}`)) return null;
      const best = [...(v.sources ?? [])].filter((s) => s.format === 'mp4').sort((a, b) => b.height - a.height)[0];
      return { url: best?.url ?? v.originalSource?.url ?? null };
    },
  };
}
