import { DEFAULTS, GLOBAL_TABLES, type Repo, type Scope, type Table, type Tables } from './schema.ts';

export type Data = { [K in Table]: Tables[K][] };
export const emptyData = (): Data => Object.fromEntries(Object.keys(DEFAULTS).map((t) => [t, []])) as unknown as Data;
const copy = <T>(v: T): T => structuredClone(v);

/** In-memory store for the demo and the tests. It applies the same provider isolation as PostgreSQL. */
export function memoryRepo(data: Data, scope: Scope, newId: () => string): Repo {
  const owner = typeof scope === 'object' ? scope.provider : null;
  const rows = (table: Table): any[] => {
    if (!owner) return data[table];
    if (table === 'providers') return data.providers.filter((r) => r.id === owner);
    if (table === 'users') return data.users.filter((r) => r.provider_id === owner);
    if (table === 'sessions') return data.sessions.filter((s) => data.users.some((u) => u.id === s.user_id && u.provider_id === owner));
    return (data[table] as any[]).filter((r) => r.provider_id === owner);
  };
  const match = (table: Table, where: any = {}) => rows(table).filter((r) => Object.entries(where).every(([k, v]) => r[k] === v));
  return {
    async list(table, where, o = {}) {
      let out = match(table, where);
      for (const [k, v] of Object.entries(o.gte ?? {})) out = out.filter((r) => r[k] !== null && r[k] >= (v as string));
      if (o.order) out = [...out].sort((a, b) => (a[o.order] < b[o.order] ? -1 : a[o.order] > b[o.order] ? 1 : 0) * (o.desc ? -1 : 1));
      return copy(o.limit ? out.slice(0, o.limit) : out);
    },
    async find(table, where) { return copy(match(table, where)[0] ?? null); },
    async count(table, where) { return match(table, where).length; },
    async insert(table, row) {
      const full: any = { id: newId(), ...copy(DEFAULTS[table]), ...copy(row) };
      if (owner && GLOBAL_TABLES.has(table)) throw new Error('forbidden');
      if (owner) full.provider_id = owner;
      (data[table] as any[]).push(full);
      return copy(full);
    },
    async update(table, id, patch) {
      const row = match(table, { id })[0];
      if (!row) return null;
      const { id: _id, provider_id: _p, ...rest } = copy(patch) as any;
      Object.assign(row, owner ? rest : { ...rest, ...(_p !== undefined ? { provider_id: _p } : {}) });
      return copy(row);
    },
    async remove(table, id) {
      const row = match(table, { id })[0];
      if (!row) return false;
      (data as any)[table] = (data[table] as any[]).filter((r) => r !== row);
      if (table === 'services') data.packages.forEach((p) => (p.service_ids = p.service_ids.filter((s) => s !== id)));
      if (table === 'albums') data.media.forEach((m) => m.album_id === id && (m.album_id = null));
      if (table === 'clients') data.inquiries.forEach((i) => i.client_id === id && (i.client_id = null));
      return true;
    },
    async bump(row) {
      const same = data.stats.find((s) => s.provider_id === row.provider_id && s.day === row.day && s.kind === row.kind && s.service_id === row.service_id && s.city === row.city);
      if (same) same.count += row.count; else data.stats.push({ id: newId(), ...row });
    },
  };
}
