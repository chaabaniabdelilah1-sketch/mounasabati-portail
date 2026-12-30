import { BadgeCheck, Eye, FileCheck2, FileText, Images, Mail, Phone, Save, Send, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { CATEGORIES, CITIES, DAYS, DOCUMENT_KINDS, type Doc, type Provider } from '../../../core/schema.ts';
import { api, DEMO_MODE, openFile, upload, useLoad } from '../api';
import { date, fileSize, t } from '../i18n';
import { useSpace } from '../shell';
import { Area, ask, Badge, Btn, CHECKED, Drop, go, Head, IconBtn, Input, Note, PhotoField, Pick, say, Status, Tabs, useAct, Wait } from '../ui';

export const options = (list: readonly string[]) => list.map((x) => [x, t(x)] as const);
const FIELDS = ['name', 'logo_url', 'cover_url', 'category', 'categories', 'description', 'city', 'address', 'phone', 'whatsapp', 'email', 'website', 'instagram', 'facebook', 'hours'] as const;

export function Profile({ tab }: { tab: 'profil' | 'verification' }) {
  const { preview } = useSpace();
  return <><Head title={t('Mon profil entreprise')} text={t('Ces informations sont visibles sur votre page publique. Les documents de vérification restent privés.')}><Btn icon={Eye} onClick={preview}>{t('Aperçu du profil public')}</Btn></Head><Tabs value={tab} items={[['profil', t('Informations')], ['verification', t('Vérification')]]} onPick={go} />{tab === 'profil' ? <Info /> : <Verification />}</>;
}

function Info() {
  const { me, reload } = useSpace(), [f, setF] = useState(() => Object.fromEntries(FIELDS.map((k) => [k, me.provider[k]])) as Pick<Provider, (typeof FIELDS)[number]>), { busy, fields: e, run } = useAct();
  const put = (patch: Partial<Provider>) => setF((x) => ({ ...x, ...patch })), text = (k: (typeof FIELDS)[number]) => ({ value: f[k] as string, error: e[k], onText: (v: string) => put({ [k]: v }) });
  const changed = FIELDS.some((k) => JSON.stringify(f[k]) !== JSON.stringify(me.provider[k]));
  const save = (ev: React.FormEvent) => { ev.preventDefault(); void run(async () => { const r = await api('PATCH', '/profile', f); setF(Object.fromEntries(FIELDS.map((k) => [k, r.provider[k]])) as typeof f); await reload(); say(t('Profil enregistré')); }); };
  return <form className="stack" onSubmit={save} noValidate>
    <section className="card form"><h2>{t('Logo et couverture')}</h2><div style={{ display: 'grid', gap: 18, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))' }}><div style={{ maxWidth: 230 }}><PhotoField label={t('Logo de l’entreprise')} ratio="1" value={f.logo_url} error={e.logo_url} onRef={(logo_url) => put({ logo_url })} /></div><div style={{ gridColumn: 'span 2' }} className="wide-photo"><PhotoField label={t('Photo de couverture')} ratio="21 / 9" value={f.cover_url} error={e.cover_url} onRef={(cover_url) => put({ cover_url })} /></div></div><div className="row"><Btn icon={Images} onClick={() => go('galerie')}>{t('Gérer la galerie photo du profil')}</Btn></div></section>
    <section className="card form"><h2>{t('Votre entreprise')}</h2><div className="two"><Input label={t('Nom de l’entreprise')} {...text('name')} /><Pick label={t('Catégorie principale')} options={options(CATEGORIES)} {...text('category')} /></div>
      <fieldset><legend>{t('Autres catégories')}</legend><div className="chips">{CATEGORIES.filter((c) => c !== f.category).map((c) => { const on = f.categories.includes(c); return <button key={c} type="button" className="chip" aria-pressed={on} onClick={() => put({ categories: on ? f.categories.filter((x) => x !== c) : [...f.categories, c] })}>{t(c)}</button>; })}</div>{e.categories && <span className="err" style={{ color: 'var(--rouge)' }}>{t(e.categories)}</span>}</fieldset>
      <Area label={t('Description de l’entreprise')} rows={6} hint={t('Dites ce que vous faites, votre style et ce qui est compris. 60 caractères au moins.')} {...text('description')} />
      <div className="two"><Input label={t('Ville')} list="villes" {...text('city')} /><Input label={t('Adresse complète')} {...text('address')} /></div><datalist id="villes">{CITIES.map((c) => <option key={c} value={c} />)}</datalist></section>
    <section className="card form"><h2>{t('Contact et réseaux')}</h2><div className="two"><Input label={t('Téléphone')} type="tel" dir="ltr" {...text('phone')} /><Input label={t('Numéro WhatsApp')} type="tel" dir="ltr" {...text('whatsapp')} /><Input label={t('Email professionnel')} type="email" dir="ltr" hint={t('Il reçoit les alertes. Il n’apparaît pas sur la page publique.')} {...text('email')} /><Input label={t('Site web')} dir="ltr" {...text('website')} /><Input label="Instagram" dir="ltr" placeholder="@votrepage" {...text('instagram')} /><Input label="Facebook" dir="ltr" {...text('facebook')} /></div></section>
    <section className="card form"><h2>{t('Horaires d’ouverture')}</h2><div>{f.hours.map((h, i) => { const set = (p: Partial<typeof h>) => put({ hours: f.hours.map((x, j) => (j === i ? { ...x, ...p } : x)) }); return <div key={i} className="row" style={{ minHeight: 58, borderTop: i ? '1px solid var(--ligne)' : 0 }}><label className="check" style={{ width: 130 }}><input type="checkbox" checked={h.open} onChange={(x) => set({ open: x.target.checked })} />{t(DAYS[i])}</label>{h.open ? <><input className="in" style={{ width: 128 }} type="time" aria-label={`${t(DAYS[i])}, ${t('ouverture')}`} value={h.from} onChange={(x) => x.target.value && set({ from: x.target.value })} /><span className="muted">{t('à')}</span><input className="in" style={{ width: 128 }} type="time" aria-label={`${t(DAYS[i])}, ${t('fermeture')}`} value={h.to} onChange={(x) => x.target.value && set({ to: x.target.value })} /></> : <span className="muted">{t('Fermé')}</span>}</div>; })}</div></section>
    <div className="save-bar"><span className="muted">{changed ? t('Modifications non enregistrées') : t('Tout est enregistré')}</span><Btn type="submit" look="main" icon={Save} busy={busy} disabled={!changed}>{t('Enregistrer les modifications')}</Btn></div>
  </form>;
}

const KINDS: Record<Doc['kind'], [string, string]> = { registration: ['Document d’entreprise', 'Registre de commerce, patente ou carte d’auto-entrepreneur'], identity: ['Pièce d’identité du responsable', 'CIN ou passeport'], other: ['Autres justificatifs', 'Facultatif : assurance, attestation'] };
function Verification() {
  const { me, reload: refresh } = useSpace(), { data, error, reload } = useLoad<{ documents: Doc[] }>('/verification'), { busy, run } = useAct(), [sending, setSending] = useState('');
  if (!data) return <Wait error={error} retry={reload} />;
  const p = me.provider, locked = p.verification === 'under_review' || p.verification === 'verified', has = (k: string) => data.documents.some((d) => d.kind === k);
  const add = (kind: Doc['kind']) => async (files: File[]) => { for (const file of files) { setSending(kind); try { const r = await upload(file, 'document'); await api('POST', '/documents', { kind, name: file.name.slice(0, 200), file_key: r.ref, size: r.size }); } catch (e) { say(e); } } setSending(''); void reload(); };
  const open = async (d: Doc) => { try { await openFile(`/documents/${d.id}/file`); } catch { say(t('Les documents ne s’ouvrent pas dans la démo.'), true); } };
  const remove = async (d: Doc) => { if (await ask({ title: t('Supprimer ce document ?'), text: d.name, action: t('Supprimer'), danger: true })) await run(async () => { await api('DELETE', `/documents/${d.id}`); await reload(); }); };
  const steps = [['Documents', has('registration') && has('identity')], ['Examen par MOUNASABATI', p.verification === 'verified'], ['Entreprise vérifiée', p.verification === 'verified']] as const;
  return <div className="cols"><div>
    <section className="card"><header><h2>{t('Documents')}</h2><Status of={CHECKED} value={p.verification} /></header>
      {p.verification_note && <div style={{ marginBottom: 16 }}><Note tone="ambre">{p.verification_note}</Note></div>}
      <div className="stack">{DOCUMENT_KINDS.map((kind) => <div key={kind} className="field"><span className="label">{t(KINDS[kind][0])}</span><span className="hint">{t(KINDS[kind][1])}</span>{data.documents.filter((d) => d.kind === kind).map((d) => <div key={d.id} className="note" style={{ alignItems: 'center' }}><FileText size={18} /><button type="button" className="grow cut" style={{ textAlign: 'start', fontWeight: 600, minHeight: 32 }} onClick={() => open(d)}>{d.name}</button><span className="small muted">{fileSize(d.size)}, {date(d.created_at)}</span>{!locked && <IconBtn icon={Trash2} label={t('Supprimer')} onClick={() => remove(d)} />}</div>)}{!locked && <Drop accept="application/pdf,image/jpeg,image/png" multiple label={t('Ajouter un document')} hint={t('PDF, JPG ou PNG, 10 Mo au maximum')} busy={sending === kind ? t('Envoi…') : ''} onFiles={add(kind)} />}</div>)}</div>
      {!locked && <Btn look="main" icon={Send} busy={busy} style={{ marginTop: 20 }} disabled={!has('registration') || !has('identity')} onClick={() => run(async () => { await api('POST', '/verification/submit'); await refresh(); say(t('Dossier envoyé à l’équipe MOUNASABATI')); })}>{t('Envoyer pour vérification')}</Btn>}
      {DEMO_MODE && <p className="small muted" style={{ marginTop: 14 }}>{t('Démo : n’envoyez pas de vrais documents ici.')}</p>}</section>
  </div><div>
    <section className="card"><header><h2>{t('Où en est votre dossier')}</h2></header><ul className="list">{steps.map(([label, done], i) => <li key={label}><span className="arch" style={done ? { background: 'var(--vert-f)', color: 'var(--vert)' } : {}}>{done ? <BadgeCheck size={19} /> : <FileCheck2 size={19} />}</span><div className="t"><strong>{t(label)}</strong><span className="small muted">{done ? t('Terminé') : i === 1 && p.verification === 'under_review' ? t('En cours') : t('À faire')}</span></div></li>)}</ul></section>
    <section className="card"><header><h2>{t('Vérification du contact')}</h2></header><ul className="list">{([[Mail, 'Email', p.email, p.email_verified], [Phone, 'Téléphone', p.phone, p.phone_verified]] as const).map(([I, label, value, ok]) => <li key={label}><I size={19} /><div className="t"><strong>{t(label)}</strong><span className="small muted ltr">{value}</span></div><Badge tone={ok ? 'vert' : ''}>{ok ? t('Vérifié') : t('À vérifier')}</Badge></li>)}</ul><p className="small muted" style={{ marginTop: 14 }}>{t('L’équipe vous contacte pour confirmer ces coordonnées.')}</p></section>
  </div></div>;
}
