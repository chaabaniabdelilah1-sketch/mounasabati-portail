import { FilePenLine, Mail, MessageCircle, Plus, Trash2, Users } from 'lucide-react';
import { useState } from 'react';
import type { Client, Inquiry } from '../../../core/schema.ts';
import { waLink } from '../../../core/util.ts';
import { api, DEMO_MODE, useLoad } from '../api';
import { date, mad, num, t } from '../i18n';
import { Area, ask, ASK, Btn, Empty, go, Head, Input, Modal, same, say, SearchBox, Status, useAct, Wait } from '../ui';

type Row = Pick<Inquiry, 'id' | 'client_id' | 'event_type' | 'event_date' | 'status' | 'quote_amount'>;
export function Clients() {
  const { data, error, reload } = useLoad<{ items: Client[]; inquiries: Row[] }>('/clients'), [q, setQ] = useState(''), [open, setOpen] = useState<string | null>(null), [edit, setEdit] = useState<Client | 'new' | null>(null);
  if (!data) return <Wait error={error} retry={reload} />;
  const of = (c: Client) => data.inquiries.filter((i) => i.client_id === c.id), won = (c: Client) => of(c).filter((i) => i.status === 'accepted' || i.status === 'completed').reduce((n, i) => n + (i.quote_amount ?? 0), 0);
  const shown = data.items.filter((c) => !q || same(q, c.name, c.email, c.city, c.phone)), seen = data.items.find((c) => c.id === open);
  const outside = (e: React.MouseEvent) => { if (DEMO_MODE) { e.preventDefault(); say(t('Démo : ce client est fictif, aucun message ne part.')); } };
  const remove = async (c: Client) => { if (await ask({ title: t('Supprimer la fiche de {name} ?', { name: c.name }), text: t('Ses demandes de devis restent dans votre espace.'), action: t('Supprimer'), danger: true })) try { await api('DELETE', `/clients/${c.id}`); setOpen(null); await reload(); say(t('Supprimé')); } catch (e) { say(e); } };
  return <>
    <Head title={t('Mes clients')} text={t('Chaque client qui demande un devis est ajouté ici. Les autres prestataires n’y ont pas accès.')}><Btn look="main" icon={Plus} onClick={() => setEdit('new')}>{t('Ajouter un client')}</Btn></Head>
    {data.items.length > 0 && <div className="tools"><SearchBox value={q} onText={setQ} label={t('Rechercher un client')} /></div>}
    <section className="card flush">{shown.length ? <div className="scroll"><table className="cards"><thead><tr>{['Client', 'Ville', 'Téléphone', 'Demandes', 'Devis acceptés'].map((h) => <th key={h}>{t(h)}</th>)}</tr></thead><tbody>{shown.map((c) => <tr key={c.id} className="click" onClick={() => setOpen(c.id)}><td><button type="button" className="link" onClick={(e) => { e.stopPropagation(); setOpen(c.id); }}><bdi>{c.name}</bdi></button><div className="small muted ltr">{c.email}</div></td><td className="right">{t(c.city)}</td><td data-l={t('Téléphone')}><span className="ltr num">{c.phone}</span></td><td className="num" data-l={t('Demandes')}>{num(of(c).length)}</td><td className="num whole" data-l={t('Devis acceptés')}>{mad(won(c))}</td></tr>)}</tbody></table></div> : <Empty icon={Users} title={data.items.length ? t('Aucun résultat') : t('Pas encore de client')} text={data.items.length ? t('Essayez un autre nom ou une autre ville.') : t('Vos clients apparaissent après leur première demande. Vous pouvez aussi les ajouter.')} />}</section>
    {seen && <Modal look="side" title={seen.name} onClose={() => setOpen(null)} footer={<><Btn look="danger" icon={Trash2} onClick={() => remove(seen)}>{t('Supprimer')}</Btn><Btn look="main" icon={FilePenLine} onClick={() => setEdit(seen)}>{t('Modifier')}</Btn></>}><div className="stack">
      <section className="card stack"><dl className="facts">{([['Email', seen.email], ['Téléphone', seen.phone], ['Ville', t(seen.city)], ['Ajouté le', date(seen.created_at)]] as const).filter((x) => x[1]).map(([k, v]) => <div key={k}><dt>{t(k)}</dt><dd>{v}</dd></div>)}</dl><div className="row">{seen.phone && <a className="btn" href={waLink(seen.phone)} target="_blank" rel="noopener" onClick={outside}><MessageCircle size={18} />WhatsApp</a>}{seen.email && <a className="btn" href={`mailto:${seen.email}`} onClick={outside}><Mail size={18} />{t('Email')}</a>}</div></section>
      <section className="card"><header><h3>{t('Notes privées')}</h3></header><p className={seen.notes ? 'pre' : 'muted'}>{seen.notes || t('Aucune note.')}</p></section>
      <section className="card"><header><h3>{t('Ses demandes')}</h3></header>{of(seen).length ? <ul className="list">{of(seen).map((i) => <li key={i.id}><button type="button" className="line" onClick={() => go(`demandes:${i.id}`)}><span className="grow"><strong>{t(i.event_type)}</strong><span className="small muted" style={{ display: 'block' }}>{i.event_date && date(i.event_date)}{i.quote_amount !== null && `, ${mad(i.quote_amount)}`}</span></span><Status of={ASK} value={i.status} /></button></li>)}</ul> : <p className="muted">{t('Aucune demande pour ce client.')}</p>}</section></div></Modal>}
    {edit && <ClientForm old={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onDone={reload} />}
  </>;
}
function ClientForm({ old, onClose, onDone }: { old: Client | null; onClose: () => void; onDone: () => Promise<void> }) {
  const [f, setF] = useState({ name: old?.name ?? '', email: old?.email ?? '', phone: old?.phone ?? '', city: old?.city ?? '', notes: old?.notes ?? '' }), { busy, fields, run } = useAct();
  const text = (k: keyof typeof f) => ({ value: f[k], error: fields[k], onText: (v: string) => setF({ ...f, [k]: v }) });
  return <Modal title={old ? t('Modifier le client') : t('Nouveau client')} onClose={onClose} footer={<><Btn onClick={onClose}>{t('Annuler')}</Btn><Btn look="main" busy={busy} onClick={() => run(async () => { await api(old ? 'PATCH' : 'POST', old ? `/clients/${old.id}` : '/clients', f); await onDone(); say(t('Client enregistré')); onClose(); })}>{t('Enregistrer')}</Btn></>}><div className="form"><Input label={t('Nom')} {...text('name')} /><div className="two"><Input label={t('Téléphone')} type="tel" dir="ltr" {...text('phone')} /><Input label={t('Email')} type="email" dir="ltr" {...text('email')} /></div><Input label={t('Ville')} {...text('city')} /><Area label={t('Notes privées')} {...text('notes')} /></div></Modal>;
}
