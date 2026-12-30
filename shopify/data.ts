// The portal's data, kept in the store's own Shopify account.
// Rows are grouped in documents. A document is compressed and saved in private metafields of the MOUNASABATI app: no page of the store and no other app can read them.
// Saving names the version that was read. If someone else saved in between, Shopify refuses the whole save and the request runs again on fresh data.
import { emptyData, memoryRepo, type Data } from '../core/memory.ts';
import type { Repo, Scope, Table } from '../core/schema.ts';
import { join } from '../core/files.ts';
import { refused, type Shopify, type UserError } from './admin-api.ts';
import { fromBase64, toBase64 } from './secrets.ts';

const GROUPS = {
  comptes: ['users', 'sessions'], annuaire: ['providers', 'subscriptions'], offres: ['services', 'packages', 'documents'], // for everyone
  fiche: ['albums', 'media', 'availability', 'invoices'], demandes: ['clients', 'inquiries', 'messages'], journal: ['notifications', 'activity', 'stats'], // one per provider
} as const satisfies Record<string, readonly Table[]>;
type Group = keyof typeof GROUPS;
const groupOf = Object.fromEntries(Object.entries(GROUPS).flatMap(([g, tables]) => tables.map((t) => [t, g]))) as Record<Table, Group>;
const PER_PROVIDER = new Set<Group>(['fiche', 'demandes', 'journal']);

/** Shopify accepts 128 KB per value and 25 values per save. */
export const PART = 120_000, BATCH = 25;
const MAX_PARTS = 24, LINES = 20;
/** What the journal keeps: the newest notifications and activity, and 13 months of statistics. */
const KEEP = { notifications: 300, activity: 200, statDays: 400 };

export interface Piece { ownerId: string; namespace: string; key: string; type: 'json'; value: string; compareDigest?: string | null }
export const SAVE = 'mutation Save($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { metafields { key } userErrors { field message code } } }';
export class Conflict extends Error {}

const through = async (bytes: Uint8Array, stream: CompressionStream | DecompressionStream) => new Uint8Array(await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream as any)).arrayBuffer());
const zip = async (v: unknown) => toBase64(await through(new TextEncoder().encode(JSON.stringify(v)), new CompressionStream('gzip')));
const unzip = async (parts: string[]) => JSON.parse(new TextDecoder().decode(await through(join(parts.map(fromBase64)), new DecompressionStream('gzip'))));

interface Doc { group: Group; provider: string | null; name: string; digest: string | null; rewritten: boolean; added: ((data: Data) => void)[] }
/** Number of parts each document had last time, to read it in one go. */
const sizes = new Map<string, number>();

/** One request on the data. */
export class Work {
  private data = emptyData();
  private docs = new Map<string, Promise<Doc>>();
  private queue: { doc: Doc; ok: (d: Doc) => void; ko: (e: unknown) => void }[] = [];
  private app = '';
  constructor(private shopify: Shopify) {}

  /** Documents asked for at the same moment are read together. */
  open(group: Group, provider: string | null = null): Promise<Doc> {
    const name = `mn-${group}${provider ? `-${provider}` : ''}`, known = this.docs.get(name);
    if (known) return known;
    const doc: Doc = { group, provider, name, digest: null, rewritten: false, added: [] };
    const next = new Promise<Doc>((ok, ko) => {
      if (!this.queue.length) queueMicrotask(() => { const all = this.queue; this.queue = []; this.read(all.map((q) => q.doc)).then(() => all.forEach((q) => q.ok(q.doc)), (e) => all.forEach((q) => q.ko(e))); });
      this.queue.push({ doc, ok, ko });
    });
    this.docs.set(name, next);
    return next;
  }
  private async read(docs: Doc[], turn = 0): Promise<void> {
    if (docs.some((d) => !/^[\w-]{3,200}$/.test(d.name))) throw new Error('Unexpected document name');
    const wanted = docs.map((d) => sizes.get(d.name) ?? 1);
    const field = (i: number, p: number) => `d${i}_${p}: metafield(namespace: "${docs[i].name}", key: "p${p}") { value compareDigest }`;
    const got = (await this.shopify.ask(`query Read { currentAppInstallation { id ${docs.flatMap((_, i) => Array.from({ length: wanted[i] }, (_, p) => field(i, p))).join(' ')} } }`)).currentAppInstallation;
    this.app = got.id;
    const again: Doc[] = [];
    await Promise.all(docs.map(async (d, i) => {
      const first = got[`d${i}_0`] && { digest: got[`d${i}_0`].compareDigest as string, ...(JSON.parse(got[`d${i}_0`].value) as { v: string; n: number; d: string }) };
      if (!first) return void sizes.delete(d.name);
      sizes.set(d.name, first.n);
      const parts = Array.from({ length: first.n }, (_, p) => { const x = got[`d${i}_${p}`]; return x ? (JSON.parse(x.value) as { v: string; d: string }) : null; });
      // A part is missing or belongs to another save: the document changed while it was read.
      if (parts.some((p) => p?.v !== first.v)) return void again.push(d);
      this.fill(d, await unzip(parts.map((p) => p!.d)));
      d.digest = first.digest;
    }));
    if (again.length) { if (turn > 5) throw new Conflict(); await this.read(again, turn + 1); }
  }
  private mine = (d: Doc, r: any) => !d.provider || r.provider_id === d.provider;
  private fill(d: Doc, rows: Partial<Data>) { for (const t of GROUPS[d.group]) (this.data as any)[t] = [...(this.data[t] as any[]).filter((r) => !this.mine(d, r)), ...((rows[t] as any[]) ?? [])]; }

  repo(scope: Scope): Repo {
    const inner = memoryRepo(this.data, scope, () => crypto.randomUUID()), owner = typeof scope === 'object' ? scope.provider : null;
    const at = (table: Table, provider?: string | null) => {
      const group = groupOf[table];
      if (!PER_PROVIDER.has(group)) return this.open(group);
      if (!(owner ?? provider)) throw new Error(`${table}: which provider?`);
      return this.open(group, owner ?? provider);
    };
    /** The document of a row that this request has already read. */
    const holding = (table: Table, id: string) => at(table, (this.data[table] as any[]).find((r) => r.id === id)?.provider_id);
    return {
      list: async (t, w, o) => { await at(t, (w as any)?.provider_id); return inner.list(t, w, o); },
      find: async (t, w) => { await at(t, (w as any)?.provider_id); return inner.find(t, w); },
      count: async (t, w) => { await at(t, (w as any)?.provider_id); return inner.count(t, w); },
      insert: async (t, row) => { const d = await at(t, (row as any).provider_id), full = await inner.insert(t, row); d.added.push((data) => { (data[t] as any[]).push(structuredClone(full)); }); return full; },
      update: async (t, id, patch) => { const d = await holding(t, id), row = await inner.update(t, id, patch); if (row) d.rewritten = true; return row; },
      remove: async (t, id) => { const d = await holding(t, id), gone = await inner.remove(t, id); if (gone) d.rewritten = true; return gone; },
      bump: async (row) => { const d = await at('stats', row.provider_id); await inner.bump(row); d.added.push((data) => { void memoryRepo(data, 'system', () => crypto.randomUUID()).bump(row); }); },
    };
  }

  private async pieces(d: Doc): Promise<Piece[]> {
    const rows: any = Object.fromEntries(GROUPS[d.group].map((t) => [t, (this.data[t] as any[]).filter((r) => this.mine(d, r))]));
    if (d.group === 'journal') {
      const newest = (list: any[], n: number) => (list.length <= n ? list : [...list].sort((a, b) => (a.created_at < b.created_at ? -1 : 1)).slice(-n));
      rows.notifications = newest(rows.notifications, KEEP.notifications); rows.activity = newest(rows.activity, KEEP.activity);
      const since = new Date(Date.now() - KEEP.statDays * 86_400_000).toISOString().slice(0, 10);
      rows.stats = rows.stats.filter((s: any) => s.day >= since);
    }
    if (d.group === 'comptes') { const now = new Date().toISOString(); rows.sessions = rows.sessions.filter((s: any) => s.expires_at > now); }
    const text = await zip(rows), v = crypto.randomUUID(), n = Math.max(1, Math.ceil(text.length / PART));
    if (n > MAX_PARTS) throw new Error(`${d.name} dépasse la place prévue dans Shopify. Passez à PostgreSQL (voir README).`);
    return Array.from({ length: n }, (_, p) => ({ ownerId: this.app, namespace: d.name, key: `p${p}`, type: 'json' as const, value: JSON.stringify({ v, ...(p ? {} : { n }), d: text.slice(p * PART, (p + 1) * PART) }), ...(p ? {} : { compareDigest: d.digest }) }));
  }
  private async send(batch: Piece[]) {
    const errors = (await this.shopify.ask<{ metafieldsSet: { userErrors: UserError[] } }>(SAVE, { m: batch })).metafieldsSet.userErrors;
    if (errors.some((e) => e.code === 'STALE_OBJECT')) throw new Conflict();
    refused('enregistrement', errors);
  }
  /** Saves what changed. Accounts, profiles, services and requests go in one save: all of it or nothing. */
  async save() {
    const changed = (await Promise.all(this.docs.values())).filter((d) => d.rewritten || d.added.length);
    // New journal lines depend on nothing else, so after a conflict they are simply added to the newer journal.
    const lines = changed.filter((d) => d.group === 'journal' && !d.rewritten), first = changed.filter((d) => !lines.includes(d));
    let batch = (await Promise.all(first.map((d) => this.pieces(d)))).flat(), held: Doc[] = [];
    if (batch.length > BATCH) throw new Error('Trop de données à enregistrer en une fois.');
    let strict = first.length > 0;
    const flush = async () => {
      if (!batch.length) return;
      for (let turn = 0; ; turn++) {
        try { await this.send(batch); break; } catch (e) {
          if (!(e instanceof Conflict) || strict || turn > 10) throw e;
          await pause(turn);
          for (const d of held) this.fill(d, {});
          for (const d of held) d.digest = null;
          await this.read(held);
          for (const d of held) for (const add of d.added) add(this.data);
          batch = (await Promise.all(held.map((d) => this.pieces(d)))).flat();
        }
      }
      batch = []; held = []; strict = false;
    };
    for (const d of lines) { const p = await this.pieces(d); if (batch.length + p.length > LINES) await flush(); batch.push(...p); held.push(d); }
    await flush();
  }
}
const pause = (turn: number) => new Promise((r) => setTimeout(r, 40 + Math.random() * 120 * (turn + 1)));

/** Runs a request, and runs it again on fresh data when another change was saved first. */
export async function transaction<T>(shopify: Shopify, attempt: (work: Work) => Promise<{ ok: boolean; value: T }>): Promise<T> {
  for (let turn = 0; ; turn++) {
    const work = new Work(shopify);
    try {
      const { ok, value } = await attempt(work);
      if (ok) await work.save();
      return value;
    } catch (e) { if (!(e instanceof Conflict) || turn >= 14) throw e; }
    await pause(turn);
  }
}
