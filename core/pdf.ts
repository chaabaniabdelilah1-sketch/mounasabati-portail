import { PLANS, type Invoice, type Provider } from './schema.ts';

// Small PDF writer (one page, built-in Helvetica): enough for an invoice, without a library.
const ansi: Record<string, number> = { '€': 128, '’': 146, '‘': 145, '“': 147, '”': 148, '–': 150, '—': 151, 'œ': 156, 'Œ': 140 };
const enc = (s: string) => [...s].map((c) => {
  const n = ansi[c] ?? c.charCodeAt(0);
  if (n > 255) return '?';
  return c === '(' || c === ')' || c === '\\' ? `\\${c}` : n < 128 ? c : `\\${n.toString(8).padStart(3, '0')}`;
}).join('');

export function invoicePdf(invoice: Invoice, provider: Pick<Provider, 'name' | 'address' | 'city'>, statusLabel: string): Uint8Array {
  const plan = PLANS[invoice.plan].name;
  const day = invoice.issued_on.split('-').reverse().join('/');
  const out: string[] = [];
  const text = (x: number, y: number, size: number, s: string, bold = false, color = '0.21 0.07 0.13') => out.push(`BT ${color} rg /${bold ? 'F2' : 'F1'} ${size} Tf ${x} ${y} Td (${enc(s)}) Tj ET`);
  out.push('0.48 0.06 0.24 rg 0 772 595 70 re f', '0.83 0.69 0.22 rg 0 768 595 4 re f');
  text(48, 798, 22, 'MOUNASABATI', true, '1 1 1');
  text(420, 800, 13, `Facture ${invoice.number}`, true, '1 1 1');
  text(48, 720, 11, 'Facturé à', true); text(48, 702, 12, provider.name); text(48, 686, 11, [provider.address, provider.city].filter(Boolean).join(', '));
  text(380, 720, 11, 'Date', true); text(380, 702, 12, day); text(380, 680, 11, `Statut : ${statusLabel}`);
  out.push('0.95 0.91 0.86 rg 48 622 499 28 re f');
  text(60, 632, 11, 'Désignation', true); text(450, 632, 11, 'Montant', true);
  text(60, 598, 11, `Abonnement ${plan}, 1 mois`); text(450, 598, 11, `${invoice.amount} MAD`);
  out.push('0.83 0.69 0.22 RG 48 580 m 547 580 l S');
  text(380, 556, 13, 'Total', true); text(450, 556, 13, `${invoice.amount} MAD`, true);
  if (invoice.is_demo) text(48, 500, 12, 'SPÉCIMEN : facture de démonstration, sans valeur comptable.', true, '0.48 0.06 0.24');
  const stream = out.join('\n');
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>', `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];
  let pdf = '%PDF-1.4\n';
  const at = objects.map((o, i) => { const p = pdf.length; pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; });
  const xref = pdf.length;
  pdf += `xref\n0 7\n0000000000 65535 f \n${at.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}trailer << /Size 7 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Uint8Array.from(pdf, (c) => c.charCodeAt(0));
}
