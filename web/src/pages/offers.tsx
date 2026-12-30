import { Copy, Eye, FilePenLine, MapPin, MoreHorizontal, Package, Plus, Send, Sparkles, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { CATEGORIES, PLANS, type Pack, type Service } from '../../../core/schema.ts';
import { packPrice } from '../../../core/util.ts';
import { api, Failure, src, upload, useLoad } from '../api';
import { date, mad, num, t } from '../i18n';
import { Pop, useSpace } from '../shell';
import { priceText } from '../texts';
import { Area, ask, Badge, Btn, Drop, Empty, go, Head, IconBtn, Input, ITEM, Modal, Money, Note, PhotoField, Pick, same, say, SearchBox, Status, Switch, Tabs, useAct, useView, Wait } from '../ui';
import { options } from './profile';

type Kind = 'services' | 'packages';
const FILTERS = [['all', 'Tous'], ['published', 'Publiés'], ['pending', 'En attente'], ['draft', 'Brouillons'], ['rejected', 'À corriger']] as const;

/** Services and packages share the same grid, actions and approval steps. */
export function Offers({ kind }: { kind: Kind }) {
  const { me, reload: refresh } = useSpace(), [, arg] = useView(), list = useLoad<{ items: (Service | Pack)[] }>(`/${kind}`), services = useLoad<{ items: Service[] }>('/services');
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>('all'), [cat, setCat] = useState(''), [q, setQ] = useState(''), [edit, setEdit] = useState<Service | Pack | 'new' | null>(null), [look, setLook] = useState<Service | Pack | null>(null);
  const isPack = kind === 'packages', plan = PLANS[me.subscription.plan], allowed = !isPack || plan.packages, items = list.data?.items;
  const full = !isPack && plan.services !== null && (items?.length ?? 0) >= plan.services;
  useEffect(() => { if (arg === 'nouveau' && items && allowed) { go(isPack ? 'packs' : 'services'); if (!full) setEdit('new'); } }, [arg, items]);
  if (!items || !services.data) return <Wait error={list.error ?? services.error} retry={() => { void list.reload(); void services.reload(); }} />;
  const nameOf = (i: Service | Pack) => ('title' in i ? i.title : i.name);
  const done = async (text: string) => { await Promise.all([list.reload(), services.reload(), refresh()]); say(text); };
  const act = async (f: () => Promise<unknown>, text: string) => { try { await f(); await done(text); } catch (e) { say(e); } };
  const remove = async (i: Service | Pack) => { if (await ask({ title: t('Supprimer « {name} » ?', { name: nameOf(i) }), text: t('Cette publication disparaît de votre page. Cette action est définitive.'), action: t('Supprimer'), danger: true })) void act(() => api('DELETE', `/${kind}/${i.id}`), t('Supprimé')); };
  const shown = items.filter((i) => (filter === 'all' || i.status === filter) && (!cat || ('category' in i && i.category === cat)) && (!q || same(q, nameOf(i), i.description)));
  const add = isPack ? t('Créer un pack') : t('Ajouter un service');
  return <>
    <Head title={isPack ? t('Mes packs et offres') : t('Mes services et produits')} text={isPack ? t('Regroupez plusieurs services dans une offre à prix clair.') : t('Publiez autant de services et de produits que votre plan le permet, chacun avec ses photos et son prix.')}>{allowed && <Btn look="main" icon={Plus} disabled={full} onClick={() => setEdit('new')}>{add}</Btn>}</Head>
    {!allowed && <Note tone="ambre"><div className="row between"><span className="grow">{t('Les packs sont inclus à partir du plan Pro.')}</span><Btn look="main sm" onClick={() => go('abonnement')}>{t('Voir les plans')}</Btn></div></Note>}
    {full && <Note tone="ambre"><div className="row between"><span className="grow">{t('Vous utilisez les {n} services de votre plan {plan}.', { n: plan.services!, plan: plan.name })}</span><Btn look="main sm" onClick={() => go('abonnement')}>{t('Voir les plans')}</Btn></div></Note>}
    {items.length > 0 && <><Tabs value={filter} items={FILTERS.map(([v, l]) => [v, t(l), v === 'all' ? items.length : items.filter((i) => i.status === v).length] as const)} onPick={setFilter} /><div className="tools"><SearchBox value={q} onText={setQ} label={t('Rechercher')} />{!isPack && <select className="in" aria-label={t('Catégorie')} value={cat} onChange={(e) => setCat(e.target.value)}><option value="">{t('Toutes les catégories')}</option>{CATEGORIES.filter((c) => items.some((i) => 'category' in i && i.category === c)).map((c) => <option key={c} value={c}>{t(c)}</option>)}</select>}</div></>}
    {shown.length ? <div className="grid">{shown.map((i) => <OfferCard key={i.id} item={i} services={services.data!.items} actions={<>
      <Switch on={i.active} label={i.active ? t('Actif') : t('Inactif')} onToggle={(active) => act(() => api('POST', `/${kind}/${i.id}/active`, { active }), active ? t('Activé') : t('Désactivé'))} />
      <IconBtn icon={FilePenLine} label={t('Modifier')} onClick={() => setEdit(i)} />
      <Pop button={(toggle, open) => <IconBtn icon={MoreHorizontal} label={t('Plus d’actions')} aria-expanded={open} onClick={toggle} />}>{(close) => <div className="menu"><button type="button" onClick={() => { close(); setLook(i); }}><Eye size={18} />{t('Aperçu')}</button>{allowed && !full && <button type="button" onClick={() => { close(); void act(() => api('POST', `/${kind}/${i.id}/duplicate`), t('Copie créée en brouillon')); }}><Copy size={18} />{t('Dupliquer')}</button>}<button type="button" className="danger" onClick={() => { close(); void remove(i); }}><Trash2 size={18} />{t('Supprimer')}</button></div>}</Pop>
    </>} />)}</div> : <div className="card">{items.length ? <Empty icon={isPack ? Package : Sparkles} title={t('Aucun résultat')} text={t('Changez la recherche ou les filtres.')}><Btn onClick={() => { setQ(''); setCat(''); setFilter('all'); }}>{t('Effacer les filtres')}</Btn></Empty> : <Empty icon={isPack ? Package : Sparkles} title={isPack ? t('Votre premier pack') : t('Votre premier service')} text={isPack ? t('Exemple : salon des mariés, tables et coordination dans un seul prix.') : t('Ajoutez un titre, une photo et un prix. Vous pouvez garder un brouillon et le finir plus tard.')}>{allowed && <Btn look="main" icon={Plus} onClick={() => setEdit('new')}>{add}</Btn>}</Empty>}</div>}
    {edit && (isPack ? <PackForm old={edit === 'new' ? null : (edit as Pack)} services={services.data.items} onClose={() => setEdit(null)} onDone={done} /> : <ServiceForm old={edit === 'new' ? null : (edit as Service)} onClose={() => setEdit(null)} onDone={done} />)}
    {look && <Modal title={t('Aperçu')} look="wide" onClose={() => setLook(null)}><OfferDetail item={look} services={services.data.items} /></Modal>}
  </>;
}

export const Price = ({ item }: { item: Service | Pack }) => { if ('title' in item) { const p = priceText(item); return <p className="price">{p.before && <small>{p.before} </small>}{p.price}</p>; } const now = packPrice(item)!; return <p className="price">{mad(now)}{item.discount > 0 && <> <s>{mad(item.price!)}</s></>}</p>; };
export function OfferCard({ item: i, services, actions, open }: { item: Service | Pack; services: Service[]; actions?: React.ReactNode; open?: () => void }) {
  const isPack = 'name' in i, name = isPack ? i.name : i.title, inside = isPack ? i.service_ids.filter((s) => services.some((x) => x.id === s)).length + i.extras.length : 0;
  return <article className={`card offer ${i.active ? '' : 'off'}`}><div className="photo">{i.cover_url ? <img src={src(i.cover_url)} alt="" loading="lazy" /> : <Sparkles size={34} />}{actions && <Status of={ITEM} value={i.status} />}{isPack && i.discount > 0 && <Badge tone="or">−{num(i.discount)} %</Badge>}</div>
    <div className="in-card"><h3>{open ? <button type="button" style={{ font: 'inherit', textAlign: 'start' }} onClick={open}><bdi>{name}</bdi></button> : name}</h3>{!isPack ? <p className="small muted">{t(i.category)}</p> : inside > 0 && <p className="small muted">{t('{n} prestations comprises', { n: inside })}</p>}{!isPack && i.location && <p className="small muted row" style={{ gap: 5, flexWrap: 'nowrap' }}><MapPin size={15} /><span className="cut">{i.location}</span></p>}{isPack && i.valid_to && <p className="small muted">{t('Valable jusqu’au {date}', { date: date(i.valid_to) })}</p>}<Price item={i} />{actions && i.status === 'rejected' && i.review_note && <p className="note rouge small">{i.review_note}</p>}</div>
    {actions && <footer>{actions}</footer>}</article>;
}
export function OfferDetail({ item: i, services }: { item: Service | Pack; services: Service[] }) {
  const isPack = 'name' in i, photos = [i.cover_url, ...(isPack ? [] : i.gallery)].filter(Boolean), [n, setN] = useState(0);
  return <div className="stack">{photos.length > 0 && <div className="pic" style={{ aspectRatio: '16 / 9' }}><img src={src(photos[n])} alt="" /></div>}{photos.length > 1 && <div className="thumbs">{photos.map((p, k) => <button key={k} type="button" className="pic" style={{ outline: k === n ? '3px solid var(--or)' : 0 }} aria-label={t('Photo {n}', { n: k + 1 })} aria-pressed={k === n} onClick={() => setN(k)}><img src={src(p)} alt="" /></button>)}</div>}
    <div className="offer"><h2 style={{ fontSize: 25 }}>{isPack ? i.name : i.title}</h2><Price item={i} /></div><p className="pre">{i.description}</p>
    {isPack ? <><div><h3>{t('Compris dans le pack')}</h3><ul style={{ listStyle: 'disc', paddingInlineStart: 20, marginTop: 8 }}>{services.filter((s) => i.service_ids.includes(s.id)).map((s) => <li key={s.id}><bdi>{s.title}</bdi></li>)}{i.extras.map((x) => <li key={x}>{x}</li>)}</ul></div>{i.valid_to && <p className="muted">{t('Valable jusqu’au {date}', { date: date(i.valid_to) })}</p>}{i.conditions && <div><h3>{t('Conditions')}</h3><p className="pre">{i.conditions}</p></div>}</>
      : <><dl className="facts">{([['Catégorie', t(i.category)], ['Lieu', i.location], ['Disponibilité', i.availability]] as const).filter((x) => x[1]).map(([k, v]) => <div key={k}><dt>{t(k)}</dt><dd>{v}</dd></div>)}</dl>{i.options.length > 0 && <div><h3>{t('Options')}</h3><ul className="list" style={{ marginTop: 12 }}>{i.options.map((o) => <li key={o.name}><span className="grow">{o.name}</span><strong>{o.price === null ? t('Sur devis') : `+ ${mad(o.price)}`}</strong></li>)}</ul></div>}</>}
  </div>;
}

/** Footer of both forms: keep a draft, or send it to the MOUNASABATI team. */
function Actions({ status, busy, save, close }: { status?: Service['status']; busy: boolean; save: (submit: boolean) => void; close: () => void }) {
  if (status === 'published') return <><span className="small muted grow">{t('Un nouveau texte ou une nouvelle photo repasse en validation. Un nouveau prix est en ligne tout de suite.')}</span><Btn onClick={close}>{t('Annuler')}</Btn><Btn look="main" busy={busy} onClick={() => save(false)}>{t('Enregistrer')}</Btn></>;
  return <><Btn onClick={close}>{t('Annuler')}</Btn><Btn busy={busy} onClick={() => save(false)}>{status === 'pending' ? t('Enregistrer') : t('Enregistrer le brouillon')}</Btn>{status !== 'pending' && <Btn look="main" icon={Send} busy={busy} onClick={() => save(true)}>{t('Envoyer pour validation')}</Btn>}</>;
}
function useOffer<T extends object>(kind: Kind, id: string | undefined, start: T, onClose: () => void, onDone: (text: string) => Promise<void>) {
  const [f, setF] = useState(start), act = useAct(), put = (p: Partial<T>) => setF((x) => ({ ...x, ...p })), dirty = JSON.stringify(f) !== JSON.stringify(start);
  const save = (submit: boolean) => act.run(async () => { const { item } = await api(id ? 'PATCH' : 'POST', id ? `/${kind}/${id}` : `/${kind}`, { ...f, submit }); await onDone(item.status === 'pending' ? t('Envoyé à l’équipe MOUNASABATI pour validation') : t('Enregistré')); onClose(); }).then((ok) => { if (!ok) setTimeout(() => document.querySelector('dialog .err')?.scrollIntoView({ block: 'center' }), 50); });
  const close = async () => { if (!dirty || (await ask({ title: t('Quitter sans enregistrer ?'), text: t('Vos modifications seront perdues.'), action: t('Quitter'), danger: true }))) onClose(); };
  return { f, put, save, close, ...act };
}

function ServiceForm({ old, onClose, onDone }: { old: Service | null; onClose: () => void; onDone: (s: string) => Promise<void> }) {
  const { me } = useSpace(), blank = { title: '', category: me.provider.category as Service['category'], description: '', cover_url: '', gallery: [] as string[], price: null as number | null, price_type: 'from' as Service['price_type'], location: me.provider.city, availability: '', options: [] as Service['options'] };
  const start = old ? (Object.fromEntries(Object.keys(blank).map((k) => [k, old[k as keyof Service]])) as unknown as typeof blank) : blank;
  const { f, put, save, close, busy, fields: e } = useOffer('services', old?.id, start, onClose, onDone), [sending, setSending] = useState('');
  const addPhotos = async (files: File[]) => { const refs: string[] = []; for (const [i, file] of files.slice(0, 12 - f.gallery.length).entries()) { setSending(`${t('Envoi…')} ${i + 1}/${files.length}`); try { const r = await upload(file); if (r.kind !== 'image') throw new Failure('Choisissez une photo.'); refs.push(r.ref); } catch (x) { say(x); } } setSending(''); put({ gallery: [...f.gallery, ...refs] }); };
  return <Modal title={old ? t('Modifier le service') : t('Nouveau service ou produit')} look="side" onClose={close} head={old && <Status of={ITEM} value={old.status} />} footer={<Actions status={old?.status} busy={busy} save={save} close={close} />}><div className="form">
    {old?.status === 'rejected' && old.review_note && <Note tone="rouge"><strong>{t('À corriger')} :</strong> {old.review_note}</Note>}
    <Input label={t('Titre')} placeholder={t('Exemple : salon des mariés et arche florale')} value={f.title} error={e.title} onText={(title) => put({ title })} />
    <div className="two"><Pick label={t('Catégorie')} options={options(CATEGORIES)} value={f.category} error={e.category} onText={(v) => put({ category: v as Service['category'] })} /><Input label={t('Lieu de la prestation')} value={f.location} onText={(location) => put({ location })} /></div>
    <Area label={t('Description')} rows={5} hint={t('Ce qui est compris, la durée, le nombre d’invités.')} value={f.description} error={e.description} onText={(description) => put({ description })} />
    <fieldset><legend>{t('Type de prix')}</legend><div className="chips">{([['from', 'À partir de'], ['fixed', 'Prix fixe'], ['quote', 'Sur devis']] as const).map(([v, l]) => <button key={v} type="button" className="chip" aria-pressed={f.price_type === v} onClick={() => put({ price_type: v })}>{t(l)}</button>)}</div></fieldset>
    <div className="two">{f.price_type !== 'quote' && <Money label={t('Prix')} value={f.price} error={e.price} onValue={(price) => put({ price })} />}<Input label={t('Disponibilité')} placeholder={t('Exemple : du jeudi au dimanche')} value={f.availability} onText={(availability) => put({ availability })} /></div>
    <PhotoField label={t('Photo de couverture')} value={f.cover_url} error={e.cover_url} onRef={(cover_url) => put({ cover_url })} />
    <div className="field"><span className="label">{t('Autres photos')} ({num(f.gallery.length)}/12)</span>{f.gallery.length > 0 && <div className="thumbs">{f.gallery.map((g, i) => <div key={g + i} className="pic"><img src={src(g)} alt="" /><button type="button" className="x" aria-label={t('Retirer la photo')} onClick={() => put({ gallery: f.gallery.filter((_, j) => j !== i) })}><X size={16} /></button></div>)}</div>}{f.gallery.length < 12 && <Drop multiple accept="image/jpeg,image/png,image/webp" label={t('Ajouter des photos')} hint={t('JPG, PNG ou WebP')} busy={sending} onFiles={addPhotos} />}</div>
    <fieldset><legend>{t('Options supplémentaires')}</legend><div className="stack">{f.options.map((o, i) => { const set = (p: Partial<typeof o>) => put({ options: f.options.map((x, j) => (j === i ? { ...x, ...p } : x)) }); return <div key={i} className="row" style={{ alignItems: 'flex-end', flexWrap: 'nowrap' }}><div className="grow"><Input label={t('Option')} value={o.name} error={e[`options.${i}.name`]} onText={(name) => set({ name })} /></div><div style={{ width: 150 }}><Money label={t('Prix')} value={o.price} onValue={(price) => set({ price })} /></div><IconBtn icon={Trash2} label={t('Retirer l’option')} onClick={() => put({ options: f.options.filter((_, j) => j !== i) })} /></div>; })}<div><Btn look="sm" icon={Plus} onClick={() => put({ options: [...f.options, { name: '', price: null }] })}>{t('Ajouter une option')}</Btn></div></div></fieldset>
  </div></Modal>;
}

function PackForm({ old, services, onClose, onDone }: { old: Pack | null; services: Service[]; onClose: () => void; onDone: (s: string) => Promise<void> }) {
  const blank = { name: '', cover_url: '', description: '', service_ids: [] as string[], extras: [] as string[], price: null as number | null, discount: 0, valid_from: null as string | null, valid_to: null as string | null, conditions: '' };
  const start = old ? (Object.fromEntries(Object.keys(blank).map((k) => [k, old[k as keyof Pack]])) as unknown as typeof blank) : blank;
  const { f, put, save, close, busy, fields: e } = useOffer('packages', old?.id, start, onClose, onDone), [extra, setExtra] = useState('');
  const addExtra = () => { if (extra.trim()) { put({ extras: [...f.extras, extra.trim()] }); setExtra(''); } };
  return <Modal title={old ? t('Modifier le pack') : t('Nouveau pack')} look="side" onClose={close} head={old && <Status of={ITEM} value={old.status} />} footer={<Actions status={old?.status} busy={busy} save={save} close={close} />}><div className="form">
    {old?.status === 'rejected' && old.review_note && <Note tone="rouge"><strong>{t('À corriger')} :</strong> {old.review_note}</Note>}
    <Input label={t('Nom du pack')} placeholder={t('Exemple : pack fiançailles')} value={f.name} error={e.name} onText={(name) => put({ name })} />
    <Area label={t('Description')} value={f.description} error={e.description} onText={(description) => put({ description })} />
    <fieldset><legend>{t('Services compris')}</legend>{services.map((s) => <label key={s.id} className="check"><input type="checkbox" checked={f.service_ids.includes(s.id)} onChange={(x) => put({ service_ids: x.target.checked ? [...f.service_ids, s.id] : f.service_ids.filter((i) => i !== s.id) })} /><span className="grow"><bdi>{s.title}</bdi></span><span className="small muted">{priceText(s).price}</span></label>)}{!services.length && <p className="muted">{t('Vous n’avez pas encore de service. Écrivez ce qui est compris ci-dessous.')}</p>}{e.service_ids && <span className="small" style={{ color: 'var(--rouge)', fontWeight: 600 }}>{t(e.service_ids)}</span>}</fieldset>
    <div className="field"><div className="row" style={{ alignItems: 'flex-end', flexWrap: 'nowrap' }}><div className="grow"><Input label={t('Aussi compris')} placeholder={t('Exemple : équipe de 6 personnes')} value={extra} onText={setExtra} onKeyDown={(x) => { if (x.key === 'Enter') { x.preventDefault(); addExtra(); } }} /></div><Btn icon={Plus} onClick={addExtra}>{t('Ajouter')}</Btn></div>{f.extras.length > 0 && <div className="chips">{f.extras.map((x, i) => <button key={x + i} type="button" className="chip row" style={{ gap: 6 }} title={t('Retirer')} onClick={() => put({ extras: f.extras.filter((_, j) => j !== i) })}>{x}<X size={15} /></button>)}</div>}</div>
    <div className="two"><Money label={t('Prix du pack')} value={f.price} error={e.price} onValue={(price) => put({ price })} /><Money label={t('Remise (facultatif)')} unit="%" value={f.discount || null} error={e.discount} onValue={(v) => put({ discount: v ?? 0 })} /></div>
    {f.price !== null && f.discount > 0 && f.discount <= 90 && <Note tone="vert">{t('Le client voit {price} au lieu de {old}.', { price: mad(packPrice(f)!), old: mad(f.price) })}</Note>}
    <div className="two"><Input type="date" label={t('Valable à partir du')} value={f.valid_from ?? ''} onText={(v) => put({ valid_from: v || null })} /><Input type="date" label={t('Valable jusqu’au')} value={f.valid_to ?? ''} error={e.valid_to} onText={(v) => put({ valid_to: v || null })} /></div>
    <Area label={t('Conditions')} placeholder={t('Acompte, annulation, déplacement')} value={f.conditions} onText={(conditions) => put({ conditions })} />
    <PhotoField label={t('Photo de couverture')} value={f.cover_url} error={e.cover_url} onRef={(cover_url) => put({ cover_url })} />
  </div></Modal>;
}
