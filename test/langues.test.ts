// Every French sentence of the interface has its Arabic and English version, with the same values inside.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CATEGORIES, CITIES, DAYS, EVENTS, PLANS } from '../core/schema.ts';

const root = new URL('../', import.meta.url), read = (p: string) => readFileSync(new URL(p, root), 'utf8');
const books = { ar: JSON.parse(read('web/src/locales/ar.json')), en: JSON.parse(read('web/src/locales/en.json')) } as Record<string, Record<string, string>>;
const values = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();

test('Arabe et anglais complets', () => {
  const files = readdirSync(new URL('web/src/', root), { recursive: true }).map(String).filter((f) => f.endsWith('.tsx') || f.endsWith('.ts'));
  const keys = new Set<string>([...CATEGORIES, ...CITIES, ...EVENTS, ...DAYS, ...Object.values(PLANS).flatMap((p) => p.features)]);
  for (const f of files) for (const m of read(`web/src/${f}`).matchAll(/\bt\('((?:[^'\\]|\\.)+)'/g)) keys.add(m[1]);
  for (const m of read('core/util.ts').matchAll(/label: '([^']+)'/g)) keys.add(m[1]);
  assert.ok(keys.size > 400);
  for (const [name, book] of Object.entries(books)) {
    assert.deepEqual([...keys].filter((k) => !book[k]), [], `sans traduction (${name})`);
    for (const [fr, other] of Object.entries(book)) assert.equal(values(other), values(fr), `${name} : ${fr}`);
  }
});
