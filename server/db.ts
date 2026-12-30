import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { DEFAULTS, GLOBAL_TABLES, JSON_COLUMNS, type Repo, type Scope, type Table } from '../core/schema.ts';

pg.types.setTypeParser(1082, (v) => v); // date: keep YYYY-MM-DD
pg.types.setTypeParser(1184, (v) => new Date(v).toISOString());
pg.types.setTypeParser(20, Number);

export function openPool(url: string) {
  const pool = new pg.Pool({ connectionString: url, max: 10, connectionTimeoutMillis: 10_000, idleTimeoutMillis: 30_000 });
  pool.on('error', (e) => console.error('[db]', e.message));
  return pool;
}
export async function migrate(pool: pg.Pool, file: string) {
  const { rows } = await pool.query('select rolsuper or rolbypassrls as bypass from pg_roles where rolname = current_user');
  if (rows[0]?.bypass) throw new Error('DATABASE_URL utilise un compte qui ignore les règles de sécurité (superuser). Créez un compte simple, voir README.');
  await pool.query(readFileSync(file, 'utf8'));
}

const quote = (name: string) => `"${name}"`;
const column = (table: Table, name: string) => {
  if (name !== 'id' && !(name in DEFAULTS[table])) throw new Error(`Unknown column ${table}.${name}`);
  return quote(name);
};
const value = (name: string, v: unknown) => (JSON_COLUMNS.has(name) ? JSON.stringify(v) : v);

/** One request, one transaction. Queries run in order on one connection, each under its own scope. */
export class Work {
  private client: pg.PoolClient | null = null;
  private last: Promise<unknown> = Promise.resolve();
  private current = '';
  constructor(private pool: pg.Pool, private writes: boolean) {}

  private run(scope: Scope, sql: string, params: unknown[] = []): Promise<pg.QueryResult> {
    const next = this.last.then(async () => {
      if (!this.client) { this.client = await this.pool.connect(); await this.client.query('begin'); }
      const owner = typeof scope === 'object' ? scope.provider : '', key = owner || (scope as string);
      if (this.current !== key) {
        await this.client.query("select set_config('app.scope', $1, true), set_config('app.provider', $2, true)", [owner ? 'provider' : scope, owner]);
        // Two simultaneous changes by one provider wait for each other, so plan limits hold.
        if (owner && this.writes) await this.client.query('select pg_advisory_xact_lock(hashtext($1))', [owner]);
        this.current = key;
      }
      return this.client.query(sql, params);
    });
    this.last = next.catch(() => {});
    return next;
  }
  async end(ok: boolean) {
    await this.last;
    if (!this.client) return;
    const client = this.client;
    this.client = null;
    try { await client.query(ok ? 'commit' : 'rollback'); client.release(); } catch (e) { client.release(true); throw e; }
  }

  repo(scope: Scope): Repo {
    const owner = typeof scope === 'object' ? scope.provider : null;
    const where = (table: Table, cond: Record<string, unknown>, gte: Record<string, unknown> = {}) => {
      const params: unknown[] = [], parts: string[] = [];
      for (const [k, v] of Object.entries(cond)) if (v === null) parts.push(`${column(table, k)} is null`); else { params.push(value(k, v)); parts.push(`${column(table, k)} = $${params.length}`); }
      for (const [k, v] of Object.entries(gte)) { params.push(v); parts.push(`${column(table, k)} >= $${params.length}`); }
      // Same filter as the row-level policy, written out so the index is used.
      if (owner && !GLOBAL_TABLES.has(table)) { params.push(owner); parts.push(`provider_id = $${params.length}`); }
      return { sql: parts.length ? ` where ${parts.join(' and ')}` : '', params };
    };
    const self: Repo = {
      list: async (table, cond = {}, o = {}) => {
        const w = where(table, cond, o.gte ?? {});
        const order = o.order ? ` order by ${column(table, o.order)}${o.desc ? ' desc' : ''}, id` : '';
        return (await this.run(scope, `select * from ${quote(table)}${w.sql}${order}${o.limit ? ` limit ${Math.trunc(o.limit)}` : ''}`, w.params)).rows;
      },
      find: async (table, cond) => (await self.list(table, cond, { limit: 1 }))[0] ?? null,
      count: async (table, cond = {}) => { const w = where(table, cond); return (await this.run(scope, `select count(*) as n from ${quote(table)}${w.sql}`, w.params)).rows[0].n; },
      insert: async (table, row) => {
        if (owner && GLOBAL_TABLES.has(table)) throw new Error('forbidden');
        const full: Record<string, unknown> = { id: randomUUID(), ...DEFAULTS[table], ...row, ...(owner ? { provider_id: owner } : {}) };
        const keys = Object.keys(full);
        return (await this.run(scope, `insert into ${quote(table)} (${keys.map((k) => column(table, k))}) values (${keys.map((_, i) => `$${i + 1}`)}) returning *`, keys.map((k) => value(k, full[k])))).rows[0];
      },
      update: async (table, id, patch) => {
        const keys = Object.keys(patch).filter((k) => k !== 'id' && !(owner && k === 'provider_id') && (patch as any)[k] !== undefined);
        if (!keys.length) return self.find(table, { id } as any);
        const w = where(table, { id });
        const set = keys.map((k, i) => `${column(table, k)} = $${w.params.length + i + 1}`);
        return (await this.run(scope, `update ${quote(table)} set ${set}${w.sql} returning *`, [...w.params, ...keys.map((k) => value(k, (patch as any)[k]))])).rows[0] ?? null;
      },
      remove: async (table, id) => {
        const w = where(table, { id });
        const gone = (await this.run(scope, `delete from ${quote(table)}${w.sql}`, w.params)).rowCount! > 0;
        if (gone && table === 'services') await this.run(scope, 'update packages set service_ids = service_ids - $1::text where service_ids ? $1', [id]);
        return gone;
      },
      bump: async (row) => {
        await this.run(scope, `insert into stats (id, provider_id, day, kind, service_id, city, count) values ($1,$2,$3,$4,$5,$6,$7)
          on conflict (provider_id, day, kind, coalesce(service_id, ''), city) do update set count = stats.count + excluded.count`, [randomUUID(), row.provider_id, row.day, row.kind, row.service_id, row.city, row.count]);
      },
    };
    return self;
  }
}
