// Demo mode: the same rules as the server (core/api.ts) run in this page, on fictional data kept in memory.
import { handle, type Ctx } from '../../core/api.ts';
import { demoData, DEMO } from '../../core/demo.ts';
import { memoryRepo } from '../../core/memory.ts';
import { invoicePdf } from '../../core/pdf.ts';
import type { Transport } from './api';

let n = 0;
const id = () => `d${Date.now().toString(36)}${(++n).toString(36)}`;
const data = demoData(new Date(), { provider: 'demo', admin: 'demo' });
const ctx: Ctx = {
  repo: (scope) => memoryRepo(data, scope, id), now: () => new Date(), hash: async (p) => `p:${p}`, verify: async (p, h) => h === 'demo' || h === `p:${p}`,
  token: () => `${id()}${Math.random().toString(36).slice(2)}`, digest: async (s) => s, mail: async () => false, ownsFile: () => true,
  removeFile: async (ref) => { if (ref.startsWith('blob:')) URL.revokeObjectURL(ref); }, appUrl: '', storeUrl: '',
};
let session: string | null = null;
const call: Transport['call'] = async (method, path, body) => {
  const [p, q] = path.split('?');
  const r = await handle(ctx, { method, path: p, query: Object.fromEntries(new URLSearchParams(q)), body: body === undefined ? undefined : JSON.parse(JSON.stringify(body)), sid: session });
  if (r.session !== undefined) session = r.session;
  return { status: r.status, data: JSON.parse(JSON.stringify(r.data)) };
};
export const transport: Transport = {
  demo: true,
  call,
  upload: async (file) => ({ status: 200, data: { ref: URL.createObjectURL(file), size: file.size, kind: file.type.startsWith('video') ? 'video' : 'image' } }),
  async open(path) {
    const invoice = data.invoices.find((i) => path.includes(i.id));
    if (!invoice) throw new Error('demo-file');
    const provider = data.providers.find((p) => p.id === invoice.provider_id)!;
    const pdf = new Blob([invoicePdf(invoice, provider, { paid: 'Payée', due: 'À payer', offered: 'Offerte' }[invoice.status]) as BlobPart], { type: 'application/pdf' });
    const downloads = await (window as any).claude?.use('downloads');
    if (!downloads) throw new Error('demo-file');
    await downloads.save({ filename: `facture-${invoice.number}.pdf`, data: pdf });
  },
};
/** The demo opens already signed in. */
export const demoLogin = (who: 'provider' | 'admin') => call('POST', '/auth/login', { email: DEMO[who], password: 'demo' });
