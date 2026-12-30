import { ArrowLeft, BadgeCheck, Clock3, Camera, Crown, Globe, Heart, MapPin, MessageCircle, Phone, Send, UsersRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { DAYS, EVENTS, type Inquiry, type Media, type Message, type Pack, type Provider, type Service } from '../../../core/schema.ts';
import { dayOf, socialLink, waLink } from '../../../core/util.ts';
import { api, DEMO_MODE, src, useLoad } from '../api';
import { ago, date, mad, t } from '../i18n';
import { Area, ask, ASK, Badge, Btn, Input, Logo, Modal, Money, Note, Pick, say, Status, useAct, Wait } from '../ui';
import { OfferCard, OfferDetail } from './offers';
import { options } from './profile';
import { cityOptions } from './requests';

type Open = Omit<Provider, 'email' | 'prefs' | 'verification_note' | 'status' | 'email_verified' | 'phone_verified'> & { verified: boolean; premium: boolean };
interface Page { store?: string; provider: Open; services: Service[]; packages: Pack[]; media: Media[] }

/** The page customers see. In preview, nothing is counted and no request is sent. */
function StoreBar({ store }: { store?: string }) {
  return <nav className="store-bar"><a className="brand" href={store || undefined}><Logo /></a>{store && <a className="btn sm" href={`${store}/collections/prestataires`}><ArrowLeft size={16} className="flip" />{t('Tous les prestataires')}</a>}</nav>;
}
export function PublicPage({ slug, preview }: { slug?: string; preview?: boolean }) {
  const { data, error, reload } = useLoad<Page>(preview ? '/preview' : `/public/providers/${slug}`), [item, setItem] = useState<Service | Pack | null>(null), [photo, setPhoto] = useState<Media | null>(null), [form, setForm] = useState<string | null>(null), [liked, setLiked] = useState(false);
  const count = (kind: string, service_id: string | null = null) => { if (!preview) api('POST', `/public/providers/${slug}/events`, { kind, service_id }).catch(() => {}); };
  useEffect(() => { if (data && !preview) { count('profile_view'); document.title = `${data.provider.name}, MOUNASABATI`; } }, [!data]);
  if (!data) return <div className="pub"><div className="wrap" style={{ paddingTop: 60 }}>{error?.status === 404 ? <Note>{t('Cette page n’est pas disponible.')}</Note> : <Wait error={error} retry={reload} />}</div></div>;
  const { provider: p, services, packages, media } = data, show = (i: Service | Pack) => { setItem(i); if ('title' in i) count('service_view', i.id); }, socials = [[Globe, t('Site web'), p.website], [Camera, 'Instagram', socialLink('instagram', p.instagram)], [UsersRound, 'Facebook', socialLink('facebook', p.facebook)]] as const;
  const fake = (e: React.MouseEvent) => { if (p.is_demo) { e.preventDefault(); say(t('Entreprise de démonstration : ce lien ne mène nulle part.')); } };
  return <div className="pub">
    {!preview && <StoreBar store={data.store} />}
    <div className="cover">{p.cover_url && <img src={src(p.cover_url)} alt="" />}</div>
    <div className="wrap">
      <div className="id">{p.logo_url ? <img className="logo" src={src(p.logo_url)} alt="" /> : <span className="logo">{p.name.slice(0, 1)}</span>}<div><div className="row"><h1><bdi>{p.name}</bdi></h1>{p.verified && <Badge tone="vert" icon={BadgeCheck}>{t('Vérifié')}</Badge>}{p.premium && <Badge tone="or" icon={Crown}>Premium</Badge>}{p.is_demo && <Badge>{t('Démo')}</Badge>}</div><p className="muted row" style={{ gap: 6, marginTop: 6 }}><MapPin size={16} />{t(p.city)}, {t(p.category)}</p></div><div className="row" style={{ flex: '0 1 auto' }}>{!preview && <Btn icon={Heart} aria-pressed={liked} onClick={() => { if (!liked) { count('favorite'); setLiked(true); say(t('Ajouté à vos favoris')); } }}>{liked ? t('Dans vos favoris') : t('Ajouter aux favoris')}</Btn>}<Btn look="main" icon={Send} onClick={() => setForm('')}>{t('Demander un devis')}</Btn></div></div>
      <div className="cols"><div className="stack" style={{ gap: 34 }}>
        <section><h2>{t('Présentation')}</h2><p className="pre">{p.description || t('Ce prestataire n’a pas encore écrit sa présentation.')}</p>{p.categories.length > 0 && <div className="row" style={{ marginTop: 14 }}>{p.categories.map((c) => <Badge key={c} tone="rose">{t(c)}</Badge>)}</div>}</section>
        {services.length > 0 && <section><h2>{t('Services et produits')}</h2><div className="grid">{services.map((s) => <OfferCard key={s.id} item={s} services={services} open={() => show(s)} />)}</div></section>}
        {packages.length > 0 && <section><h2>{t('Packs et offres')}</h2><div className="grid">{packages.map((s) => <OfferCard key={s.id} item={s} services={services} open={() => show(s)} />)}</div></section>}
        {media.length > 0 && <section><h2>{t('Réalisations')}</h2><div className="shots">{media.map((m) => <button key={m.id} type="button" className="pic" style={{ aspectRatio: '4 / 3' }} aria-label={t('Agrandir')} onClick={() => setPhoto(m)}>{m.kind === 'video' ? <video src={src(m.url)} preload="metadata" muted /> : <img src={src(m.url)} alt="" loading="lazy" />}</button>)}</div></section>}
      </div><div>
        <section className="card stack"><h3>{t('Contact')}</h3>{p.address && <p className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}><MapPin size={18} />{p.address}, {t(p.city)}</p>}{p.phone && <a className="btn" href={`tel:${p.phone}`} onClick={fake}><Phone size={18} /><span className="ltr">{p.phone}</span></a>}{p.whatsapp && <a className="btn" href={waLink(p.whatsapp, t('Bonjour, je vous ai trouvé sur MOUNASABATI.'))} target="_blank" rel="noopener" onClick={fake}><MessageCircle size={18} />WhatsApp</a>}<div className="row">{socials.filter((x) => x[2]).map(([I, l, href]) => <a key={l} className="btn sm" href={href} target="_blank" rel="noopener nofollow" onClick={fake}><I size={16} />{l}</a>)}</div></section>
        <section className="card"><header><h3>{t('Horaires')}</h3><Clock3 size={18} /></header><dl style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '7px 14px', fontSize: 14 }}>{p.hours.map((h, i) => <div key={i} style={{ display: 'contents' }}><dt>{t(DAYS[i])}</dt><dd className={h.open ? 'num ltr' : 'muted'}>{h.open ? `${h.from} – ${h.to}` : t('Fermé')}</dd></div>)}</dl></section>
      </div></div>
    </div>
    {item && <Modal look="wide" title={'title' in item ? item.title : item.name} onClose={() => setItem(null)} footer={<Btn look="main" icon={Send} onClick={() => { setForm('title' in item ? item.id : ''); setItem(null); }}>{t('Demander un devis')}</Btn>}><OfferDetail item={item} services={services} /></Modal>}
    {photo && <Modal look="full" title={p.name} onClose={() => setPhoto(null)}><div className="view-photo">{photo.kind === 'video' ? <video src={src(photo.url)} controls /> : <img src={src(photo.url)} alt="" />}</div></Modal>}
    {form !== null && <AskForm page={data} preview={preview} service={form} onClose={() => setForm(null)} />}
  </div>;
}

function AskForm({ page, service, preview, onClose }: { page: Page; service: string; preview?: boolean; onClose: () => void }) {
  const [f, setF] = useState({ customer_name: '', customer_email: '', customer_phone: '', event_type: 'Mariage', event_date: '', event_city: page.provider.city, guests: null as number | null, service_id: service, budget: null as number | null, message: '', site_web: '' }), [sent, setSent] = useState(''), { busy, fields, run } = useAct();
  const put = (p: Partial<typeof f>) => setF({ ...f, ...p }), text = (k: 'customer_name' | 'customer_email' | 'customer_phone' | 'event_type' | 'event_date' | 'event_city' | 'message' | 'service_id') => ({ value: f[k], error: fields[k], onText: (v: string) => put({ [k]: v }) });
  const send = () => preview && !DEMO_MODE ? say(t('Aperçu : la demande n’est pas envoyée.')) : run(async () => { const r = await api('POST', `/public/providers/${page.provider.slug}/inquiries`, { ...f, event_date: f.event_date || null, service_id: f.service_id || null }); setSent(r.token ?? 'ok'); });
  if (sent) return <Modal title={t('Demande envoyée')} onClose={onClose} footer={<Btn look="main" onClick={onClose}>{t('Fermer')}</Btn>}><div className="stack"><p>{t('{name} a reçu votre demande et vous répondra par email ou par téléphone.', { name: page.provider.name })}</p>{!DEMO_MODE && <p><a href={`/suivi/${sent}`}>{t('Suivre ma demande')}</a></p>}</div></Modal>;
  return <Modal title={t('Demander un devis')} onClose={onClose} footer={<><Btn onClick={onClose}>{t('Annuler')}</Btn><Btn look="main" icon={Send} busy={busy} onClick={send}>{t('Envoyer la demande')}</Btn></>}><div className="form">
    <Input label={t('Votre nom')} autoComplete="name" {...text('customer_name')} /><div className="two"><Input label={t('Email')} type="email" dir="ltr" autoComplete="email" {...text('customer_email')} /><Input label={t('Téléphone (facultatif)')} type="tel" dir="ltr" autoComplete="tel" {...text('customer_phone')} /></div>
    <div className="two"><Pick label={t('Événement')} options={options(EVENTS)} {...text('event_type')} /><Input label={t('Date (si vous la connaissez)')} type="date" min={dayOf(new Date())} {...text('event_date')} /><Pick label={t('Ville')} options={cityOptions()} {...text('event_city')} /><Money label={t('Nombre d’invités')} unit="" value={f.guests || null} error={fields.guests} onValue={(guests) => put({ guests })} /></div>
    <div className="two"><Pick label={t('Service demandé')} empty={t('Demande générale')} options={page.services.map((s) => [s.id, s.title] as const)} {...text('service_id')} /><Money label={t('Budget (facultatif)')} value={f.budget} error={fields.budget} onValue={(budget) => put({ budget })} /></div>
    <Area label={t('Votre message')} {...text('message')} /><input className="sr" tabIndex={-1} autoComplete="off" aria-hidden="true" name="site_web" value={f.site_web} onChange={(e) => put({ site_web: e.target.value })} /></div></Modal>;
}

type Track = { store?: string; provider: { name: string; logo_url: string; slug: string }; inquiry: Pick<Inquiry, 'customer_name' | 'event_type' | 'event_date' | 'event_city' | 'service_title' | 'message' | 'status' | 'quote_amount' | 'quote_text' | 'quote_until' | 'created_at'>; messages: Message[] };
/** The private page a customer opens from the email: read, answer, accept or decline. */
export function Tracking({ token, onChange }: { token: string; onChange?: () => void }) {
  const { data, error, reload } = useLoad<Track>(`/public/inquiries/${token}`), [body, setBody] = useState(''), { busy, run } = useAct();
  if (!data) return <div className="pub"><div className="wrap" style={{ paddingTop: 60 }}>{error?.status === 404 ? <Note>{t('Ce lien n’est pas valable.')}</Note> : <Wait error={error} retry={reload} />}</div></div>;
  const { inquiry: i, provider: p } = data, send = (decision: 'accept' | 'decline' | null, text: string) => run(async () => { await api('POST', `/public/inquiries/${token}/reply`, { body, decision }); setBody(''); await reload(); onChange?.(); say(text); });
  return <div className="pub" style={{ padding: '26px 0' }}><div className="wrap" style={{ maxWidth: 760, gap: 18 }}><a className="brand" href={data.store || undefined} style={{ color: 'var(--bordeaux)', padding: 0 }}><Logo /></a><div className="row"><h1 className="grow">{t('Votre demande à {name}', { name: p.name })}</h1><Status of={ASK} value={i.status} /></div>
    <section className="card"><dl className="facts">{([['Événement', t(i.event_type)], ['Date', i.event_date ? date(i.event_date) : t('Date à fixer')], ['Ville', t(i.event_city)], ['Service demandé', i.service_title || t('Demande générale')]] as const).map(([k, v]) => <div key={k}><dt>{t(k)}</dt><dd>{v}</dd></div>)}</dl></section>
    {i.quote_amount !== null && <section className="card stack" style={{ borderColor: 'var(--or)' }}><div className="row between"><h2 style={{ margin: 0 }}>{t('Le devis')}</h2><strong style={{ font: '600 28px var(--titre)', color: 'var(--bordeaux)' }}>{mad(i.quote_amount)}</strong></div><p className="pre">{i.quote_text}</p>{i.quote_until && <p className="muted small">{t('Valable jusqu’au {date}', { date: date(i.quote_until) })}</p>}{i.status === 'quote_sent' && <div className="row"><Btn look="main" busy={busy} onClick={() => send('accept', t('Devis accepté. {name} est prévenu.', { name: p.name }))}>{t('Accepter le devis')}</Btn><Btn busy={busy} onClick={async () => { if (await ask({ title: t('Refuser ce devis ?'), text: t('Le prestataire en sera informé.'), action: t('Refuser'), danger: true })) void send('decline', t('Devis refusé')); }}>{t('Refuser')}</Btn></div>}</section>}
    <ul className="talk"><li className="me"><p className="pre">{i.message}</p><small>{t('Vous')}, {ago(i.created_at)}</small></li>{data.messages.map((m) => <li key={m.id} className={`${m.sender === 'customer' ? 'me' : ''} ${m.kind}`}><p className="pre">{m.body}</p><small>{m.sender === 'customer' ? t('Vous') : p.name}, {ago(m.created_at)}</small></li>)}</ul>
    <Area label={t('Écrire à {name}', { name: p.name })} value={body} onText={setBody} /><div><Btn look="main" icon={Send} busy={busy} disabled={!body.trim()} onClick={() => send(null, t('Message envoyé'))}>{t('Envoyer')}</Btn></div></div></div>;
}
