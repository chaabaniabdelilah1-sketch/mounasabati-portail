// The Node server on a real PostgreSQL database. TEST_DATABASE_URL must point to a database made for tests: it is emptied.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Ctx } from '../core/api.ts';
import type { Repo, Scope } from '../core/schema.ts';
import { firstAdmin } from '../core/web.ts';
import { createApp, transaction } from '../server/app.ts';
import { migrate, openPool } from '../server/db.ts';
import { hashPassword } from '../server/passwords.ts';

export async function start() {
  const url = process.env.TEST_DATABASE_URL ?? 'postgres://mn_test:mn_test@127.0.0.1:5432/mn_test';
  if (!/test/.test(new URL(url).pathname)) throw new Error('TEST_DATABASE_URL must name a test database.');
  const pool = openPool(url), mails: { to: string; subject: string; text: string }[] = [];
  await pool.query('drop schema public cascade; create schema public');
  await migrate(pool, 'server/schema.sql');
  await migrate(pool, 'server/schema.sql'); // Running it twice must work.
  const app = (appUrl: string) => createApp({ pool, appUrl, uploads: mkdtempSync(join(tmpdir(), 'mn-')), web: '/nonexistent', storefronts: ['https://boutique.example'], mail: async (to, subject, text) => { mails.push({ to, subject, text }); return true; } });
  let server = app('http://127.0.0.1');
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address() as AddressInfo, base = `http://127.0.0.1:${port}`;
  await new Promise((r) => server.close(r));
  server = app(base);
  await new Promise<void>((r) => server.listen(port, '127.0.0.1', r));
  const as = <T>(scope: Scope, run: (db: Repo) => Promise<T>) => transaction(pool, true, async (w) => ({ ok: true, value: await run(w.repo(scope)) }));
  return {
    base, mails, as, admins: <T>(run: (db: Repo) => Promise<T>) => as('system', run),
    firstTeam: (email: string, password: string) => transaction(pool, true, async (w) => ({ ok: true, value: await firstAdmin({ repo: (s) => w.repo(s), now: () => new Date(), hash: hashPassword } as Ctx, email, password) })),
    typeOfPublic: async (ref: string) => (await fetch(base + ref)).headers.get('content-type'),
    /** The database itself refuses, even when the application filter is missing. */
    async isolation(aId: string, bId: string) {
      const c = await pool.connect();
      await c.query('begin'); await c.query("select set_config('app.scope','provider',true), set_config('app.provider',$1,true)", [bId]);
      assert.equal((await c.query('select * from services where provider_id = $1', [aId])).rowCount, 0);
      await assert.rejects(c.query("insert into albums (id, provider_id, name, position) values ('x', $1, 'x', 0)", [aId]), /row-level security/);
      await c.query('rollback');
      assert.equal((await c.query('select * from providers')).rowCount, 0, 'without a scope nothing is visible');
      c.release();
    },
    async stop() { server.closeAllConnections(); server.close(); await pool.end(); },
  };
}
