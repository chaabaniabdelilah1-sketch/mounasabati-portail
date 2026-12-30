import { Copy, ExternalLink, FileText, Mail, MessageCircle, MessageSquareQuote, Phone, Send } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { CITIES, INQUIRY_STATUS, type Inquiry, type Message } from '../../../core/schema.ts';
import { addDays, dayOf, waLink } from '../../../core/util.ts';
import { api, DEMO_MODE, useLoad } from '../api';
import { ago, date, mad, num, t } from '../i18n';
import { useSpace } from '../shell';
import { askOptions } from '../texts';
import { Area, ASK, Btn, Empty, go, Head, Input, Modal, Money, Note, same, say, SearchBox, Status, Tabs, useAct, useView, Wait } from '../ui';

export function Requests() {
  const [, arg] = useView(), { data, error, reload } = useLoad<{ items: Inquiry[]; unread: string[] }>('/inquiries'), { me } = useSpace();
  const [filter, setFilter] = useState<Inquiry['status'] | 'all' | 'unread'>('all'), [q, setQ] = useState(''), [event, setEvent] = useState(''), [city, setCity] = useState(''), [sort, setSort] = useState('recent');
  useEffect(() => { if (arg === 'messages') setFilter('unread'); }, [arg]);
  useEffect(() => { void reload(); }, [me.counts.inquiries, me.counts.messages]);
  if (!data) return <Wait error={error} retry={reload} />;
  const { items, unread } = data, fresh = (i: Inquiry) => unread.includes(i.id);
  const shown = items.filter((i) => (filter === 'all' || (filter === 'unread' ? fresh(i) : i.status === filter)) && (!event || i.event_type === event) && (!city || i.event_city === city) && (!q || same(q, i.customer_name, i.message, i.service_title, i.event_city)))
    .sort((a, b) => sort === 'date' ? (a.event_date ?? '9').localeCompare(b.event_date ?? '9') : sort === 'budget' ? (b.budget ?? -1) - (a.budget ?? -1) : 0);
  const pick = (k: 'event_type' | 'event_city') => [...new Set(items.map((i) => i[k]).filter(Boolean))];
  return <>
    <Head title={t('Demandes de devis')} text={t('Répondez vite : les clients comparent souvent plusieurs prestataires.')} />
    {items.length > 0 && <><Tabs value={filter} onPick={setFilter} items={[['all', t('Toutes'), items.length] as const, ...(unread.length || filter === 'unread' ? [['unread', t('Non lues'), items.filter(fresh).length] as const] : []), ...INQUIRY_STATUS.map((s) => [s, t(ASK[s][0]), items.filter((i) => i.status === s).length] as const)]} />
      <div className="tools"><SearchBox value={q} onText={setQ} label={t('Rechercher un client, une ville')} /><select className="in" aria-label={t('Événement')} value={event} onChange={(e) => setEvent(e.target.value)}><option value="">{t('Tous les événements')}</option>{pick('event_type').map((x) => <option key={x} value={x}>{t(x)}</option>)}</select><select className="in" aria-label={t('Ville')} value={city} onChange={(e) => setCity(e.target.value)}><option value="">{t('Toutes les villes')}</option>{pick('event_city').map((x) => <option key={x} value={x}>{t(x)}</option>)}</select><select className="in" aria-label={t('Trier')} value={sort} onChange={(e) => setSort(e.target.value)}><option value="recent">{t('Plus récentes')}</option><option value="date">{t('Date de l’événement')}</option><option value="budget">{t('Budget le plus élevé')}</option></select></div></>}
    <section className="card flush">{shown.length ? <div className="scroll"><table className="cards"><thead><tr>{['Client', 'Événement', 'Date et ville', 'Service demandé', 'Budget', 'Reçue', 'Statut'].map((h) => <th key={h} className={h === 'Reçue' ? 'large' : ''}>{t(h)}</th>)}</tr></thead><tbody>{shown.map((i) => <tr key={i.id} className="click" onClick={() => go(`demandes:${i.id}`)}>
      <td><button type="button" className="link" onClick={(e) => { e.stopPropagation(); go(`demandes:${i.id}`); }}>{fresh(i) && <i className="unread" aria-label={t('Non lu')} />}<bdi>{i.customer_name}</bdi></button></td><td className="right">{t(i.event_type)}</td><td>{i.event_date ? date(i.event_date) : t('Date à fixer')}<div className="small muted">{t(i.event_city)}</div></td><td className="whole">{i.service_title || t('Demande générale')}</td><td className="num" style={{ whiteSpace: 'nowrap' }} data-l={t('Budget')}>{i.budget === null ? t('Non précisé') : mad(i.budget)}</td><td className="small muted right large" style={{ whiteSpace: 'nowrap' }}>{ago(i.created_at)}</td><td className="whole"><Status of={ASK} value={i.status} /></td></tr>)}</tbody></table></div>
      : items.length ? <Empty icon={MessageSquareQuote} title={t('Aucune demande ici')} text={t('Changez la recherche ou les filtres.')}><Btn onClick={() => { setFilter('all'); setQ(''); setEvent(''); setCity(''); }}>{t('Effacer les filtres')}</Btn></Empty> : <Empty icon={MessageSquareQuote} title={t('Pas encore de demande')} text={t('Quand un client demande un devis depuis votre page, vous le trouvez ici avec la date, la ville et le budget.')}><Btn look="main" onClick={() => go('services')}>{t('Publier un service')}</Btn></Empty>}</section>
    {arg && arg !== 'messages' && <Request key={arg} id={arg} onChange={reload} onClose={() => go('demandes')} />}
  </>;
}

function Request({ id, onClose, onChange }: { id: string; onClose: () => void; onChange: () => void }) {
  const { me, reload: refresh } = useSpace(), { data, error, reload } = useLoad<{ inquiry: Inquiry; messages: Message[]; link: string }>(`/inquiries/${id}`), { busy, fields, run } = useAct(), [body, setBody] = useState(''), [quote, setQuote] = useState(false), end = useRef<HTMLDivElement>(null);
  const again = async () => { await reload(); onChange(); void refresh(); };
  useEffect(() => { if (data) { onChange(); void refresh(); } }, [!data]);
  // A new message or answer from the customer shows without closing the window.
  useEffect(() => { if (data && (me.counts.messages || me.counts.notifications)) void reload().then(refresh); }, [me.counts.messages, me.counts.notifications]);
  const i = data?.inquiry;
  if (!data || !i) return <Modal look="side" title={t('Demande de devis')} onClose={onClose}><Wait error={error} retry={reload} /></Modal>;
  const token = data.link.split('/suivi/')[1];
  const hello = t('Bonjour {name}, ici {business}. Votre demande de devis : {link}', { name: i.customer_name, business: me.provider.name, link: DEMO_MODE ? t('(lien de suivi)') : data.link });
  const outside = (e: React.MouseEvent) => { if (DEMO_MODE) { e.preventDefault(); say(t('Démo : ce client est fictif, aucun message ne part.')); } };
  const told = (emailed: boolean, text: string) => (emailed ? say(text) : say(DEMO_MODE ? t('Enregistré. Dans la démo, aucun email ne part.') : t('Enregistré, mais l’email n’est pas parti. Envoyez le lien de suivi par WhatsApp.'), !DEMO_MODE));
  const send = () => run(async () => { const r = await api('POST', `/inquiries/${id}/messages`, { body }); setBody(''); await again(); told(r.emailed, t('Réponse envoyée par email')); setTimeout(() => end.current?.scrollIntoView({ behavior: 'smooth' }), 60); });
  return <Modal look="side" title={i.customer_name} onClose={onClose} head={<Status of={ASK} value={i.status} />}><div className="stack">
    <section className="card"><dl className="facts">{([['Événement', t(i.event_type)], ['Date', i.event_date ? date(i.event_date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : t('Date à fixer')], ['Ville', t(i.event_city)], ['Invités', i.guests === null ? t('Non précisé') : num(i.guests)], ['Service demandé', i.service_title || t('Demande générale')], ['Budget', i.budget === null ? t('Non précisé') : mad(i.budget)], ['Reçue le', date(i.created_at)], ...(i.quote_amount !== null ? [['Votre devis', mad(i.quote_amount)]] : [])] as [string, string][]).map(([k, v]) => <div key={k}><dt>{t(k)}</dt><dd>{v}</dd></div>)}</dl></section>
    <div className="row"><Btn look="main" icon={FileText} onClick={() => setQuote(true)}>{i.quote_amount === null ? t('Envoyer un devis') : t('Envoyer un nouveau devis')}</Btn>{i.customer_phone && <><a className="btn" href={waLink(i.customer_phone, hello)} target="_blank" rel="noopener" onClick={outside}><MessageCircle size={18} />WhatsApp</a><a className="btn" href={`tel:${i.customer_phone}`} onClick={outside}><Phone size={18} /><span className="ltr">{i.customer_phone}</span></a></>}<a className="btn" href={`mailto:${i.customer_email}?subject=${encodeURIComponent(`${me.provider.name} : ${t(i.event_type)}`)}`} onClick={outside}><Mail size={18} />{t('Email')}</a></div>
    <div className="card row"><label htmlFor="etat" style={{ fontWeight: 600 }}>{t('Statut de la demande')}</label><select id="etat" className="in" style={{ width: 'auto', flex: '1 1 180px' }} value={i.status} disabled={busy} onChange={(e) => run(async () => { await api('PATCH', `/inquiries/${id}`, { status: e.target.value }); await again(); say(e.target.value === 'accepted' && i.event_date ? t('Statut changé. La date est réservée dans votre agenda.') : t('Statut changé')); })}>{askOptions().map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
    <section className="stack"><h3>{t('Conversation')}</h3><ul className="talk"><li><p className="pre">{i.message}</p><small><bdi>{i.customer_name}</bdi>, {ago(i.created_at)}</small></li>{data.messages.map((m) => <li key={m.id} className={`${m.sender === 'provider' ? 'me' : ''} ${m.kind}`}>{m.kind === 'quote' && <strong>{t('Devis')}</strong>}<p className="pre">{m.body}</p><small>{m.sender === 'provider' ? t('Vous') : i.customer_name}, {ago(m.created_at)}{m.emailed && m.sender === 'provider' && `, ${t('envoyé par email')}`}</small></li>)}</ul>
      <div ref={end}><Area label={t('Votre réponse')} value={body} error={fields.body} placeholder={t('Écrivez au client')} onText={setBody} /></div><div className="row between"><Btn look="plain sm" icon={DEMO_MODE ? ExternalLink : Copy} onClick={() => { if (DEMO_MODE) dispatchEvent(new CustomEvent('suivi', { detail: token })); else navigator.clipboard.writeText(data.link).then(() => say(t('Lien copié')), () => say(data.link, true)); }}>{DEMO_MODE ? t('Voir la page que reçoit le client') : t('Copier le lien de suivi du client')}</Btn><Btn look="main" icon={Send} busy={busy} disabled={!body.trim()} onClick={send}>{t('Envoyer la réponse')}</Btn></div></section>
    {quote && <QuoteForm i={i} onClose={() => setQuote(false)} onDone={async (emailed) => { await again(); told(emailed, t('Devis envoyé par email')); }} />}
  </div></Modal>;
}
function QuoteForm({ i, onClose, onDone }: { i: Inquiry; onClose: () => void; onDone: (emailed: boolean) => Promise<void> }) {
  const [amount, setAmount] = useState<number | null>(i.quote_amount), [text, setText] = useState(i.quote_text), [until, setUntil] = useState(addDays(dayOf(new Date()), 15)), { busy, fields: e, run } = useAct();
  return <Modal title={t('Devis pour {name}', { name: i.customer_name })} onClose={onClose} footer={<><Btn onClick={onClose}>{t('Annuler')}</Btn><Btn look="main" icon={Send} busy={busy} onClick={() => run(async () => { const r = await api('POST', `/inquiries/${i.id}/quote`, { amount: amount ?? 0, text, until: until || null }); await onDone(r.emailed); onClose(); })}>{t('Envoyer le devis')}</Btn></>}><div className="form">
    {i.budget !== null && <Note>{t('Budget du client : {amount}', { amount: mad(i.budget) })}</Note>}
    <Money label={t('Montant total')} value={amount} error={e.amount} onValue={setAmount} /><Area label={t('Ce qui est compris')} value={text} error={e.text} rows={5} onText={setText} /><Input type="date" label={t('Devis valable jusqu’au')} value={until} error={e.until} onText={setUntil} /></div></Modal>;
}
export const cityOptions = () => CITIES.map((c) => [c, t(c)] as const);
