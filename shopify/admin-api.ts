// Talks to the store's Shopify account with the keys of the MOUNASABATI app (Dev Dashboard).
const VERSION = '2026-10';
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
export interface UserError { field: string[] | null; message: string; code?: string }

export class Shopify {
  private key: Promise<{ value: string; until: number }> | null = null;
  constructor(private store: string, private clientId: string, private secret: string) {}

  private async token(): Promise<string> {
    const known = await this.key?.catch(() => null);
    if (known && known.until > Date.now()) return known.value;
    this.key = (async () => {
      const r = await fetch(`https://${this.store}/admin/oauth/access_token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: new URLSearchParams({ grant_type: 'client_credentials', client_id: this.clientId, client_secret: this.secret }).toString() });
      if (!r.ok) throw new Error(`Shopify refuse les clés de l'application (${r.status}). Vérifiez SHOPIFY_CLIENT_ID et SHOPIFY_CLIENT_SECRET, et que l'application est installée sur la boutique.`);
      const { access_token, expires_in } = (await r.json()) as { access_token: string; expires_in: number };
      return { value: access_token, until: Date.now() + (expires_in - 600) * 1000 };
    })();
    return (await this.key).value;
  }

  /** A request that Shopify slowed down was not carried out, so it is safe to send again. Any other failure is not repeated. */
  async ask<T = any>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
    for (let turn = 0; ; turn++) {
      const r = await fetch(`https://${this.store}/admin/api/${VERSION}/graphql.json`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-shopify-access-token': await this.token() }, body: JSON.stringify({ query, variables }) });
      if (r.status === 401 && turn === 0) { this.key = null; continue; }
      const out = (r.headers.get('content-type') ?? '').includes('json') ? ((await r.json()) as { data?: T; errors?: { message: string; extensions?: { code?: string } }[] | string }) : null;
      const errors = out?.errors, slowed = r.status === 429 || (Array.isArray(errors) && errors.some((e) => e.extensions?.code === 'THROTTLED'));
      if (slowed && turn < 6) { await wait(400 * (turn + 1)); continue; }
      if (!r.ok || errors || !out?.data) throw new Error(`Shopify ${r.status}: ${JSON.stringify(errors ?? '').slice(0, 500)}`);
      return out.data;
    }
  }
}
export const refused = (what: string, errors: UserError[]) => { if (errors.length) throw new Error(`Shopify, ${what}: ${errors.map((e) => `${e.code ?? ''} ${e.message}`).join(' | ')}`); };
