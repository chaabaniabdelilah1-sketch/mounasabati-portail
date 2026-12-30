import { AlertTriangle, CheckCircle2, ImagePlus, Info, LoaderCircle, Search, Trash2, X, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useRef, useState, useSyncExternalStore, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { createRoot } from 'react-dom/client';
import type { Inquiry, Provider, Service, Subscription } from '../../core/schema.ts';
import { Failure, src, upload } from './api';
import { t } from './i18n';

// ---------- navigation ----------
export const VIEWS = ['tableau', 'profil', 'verification', 'services', 'packs', 'galerie', 'demandes', 'clients', 'disponibilites', 'statistiques', 'abonnement', 'facturation', 'parametres', 'aide', 'notifications'] as const;
export type View = (typeof VIEWS)[number];
/** `arg` opens one item, for example a quote request. It stays out of the address. */
let arg = '';
const listeners = new Set<() => void>();
const readView = (): View => { const h = location.hash.slice(1) as View; return VIEWS.includes(h) ? h : 'tableau'; };
let view = readView();
window.addEventListener('hashchange', () => { if (readView() !== view) { view = readView(); arg = ''; scrollTo(0, 0); } listeners.forEach((f) => f()); });
export function go(link: string) {
  const [v, a = ''] = link.split(':');
  const changed = v !== view;
  view = v as View; arg = a;
  if (changed) { location.hash = v; scrollTo(0, 0); }
  listeners.forEach((f) => f());
}
export const useView = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => `${view}:${arg}`).split(':') as [View, string];

// ---------- basics ----------
type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { look?: string; icon?: LucideIcon; busy?: boolean };
export const Btn = ({ look = '', icon: I, busy, children, className = '', ...p }: BtnProps) => <button type="button" {...p} disabled={p.disabled || busy} className={`btn ${look} ${className}`}>{busy ? <LoaderCircle size={18} className="spin" /> : I && <I size={18} />}{children}</button>;
export const IconBtn = ({ icon: I, label, className = '', ...p }: { icon: LucideIcon; label: string } & ButtonHTMLAttributes<HTMLButtonElement>) => <button type="button" title={label} aria-label={label} {...p} className={`icon ${className}`}><I size={19} />{p.children}</button>;
/** A video is playable a minute or two after it was sent: until then this says so, and tries again by itself. */
export function Film({ url, controls = false }: { url: string; controls?: boolean }) {
  const [turn, setTurn] = useState(0), [waiting, setWaiting] = useState(false);
  useEffect(() => { if (!waiting) return; const id = setTimeout(() => { setWaiting(false); setTurn((n) => n + 1); }, 15_000); return () => clearTimeout(id); }, [waiting]);
  return waiting && turn < 20 ? <span className="film-wait">{t('Vidéo en préparation…')}</span> : <video key={turn} src={src(url)} controls={controls} muted={!controls} preload="metadata" onError={() => setWaiting(true)} />;
}
export const Badge = ({ tone = '', icon: I, children }: { tone?: string; icon?: LucideIcon; children: ReactNode }) => <span className={`badge ${tone}`}>{I && <I size={14} />}{children}</span>;
export const Empty = ({ icon: I, title, text, children }: { icon: LucideIcon; title: string; text: string; children?: ReactNode }) => <div className="empty"><span className="arch"><I size={30} /></span><h3>{title}</h3><p>{text}</p>{children}</div>;
export const Note = ({ tone = '', icon: I = Info, children }: { tone?: string; icon?: LucideIcon; children: ReactNode }) => <div className={`note ${tone}`}><I size={18} /><div className="grow">{children}</div></div>;
export const Head = ({ title, text, children }: { title: string; text?: string; children?: ReactNode }) => <div className="page-head"><div className="grow"><h1>{title}</h1>{text && <p>{text}</p>}</div>{children}</div>;
export const Avatar = ({ provider }: { provider: Pick<Provider, 'name' | 'logo_url'> }) => provider.logo_url ? <img className="avatar" src={src(provider.logo_url)} alt="" /> : <span className="avatar" aria-hidden>{provider.name.slice(0, 1)}</span>;
export const Meter = ({ value, max, gold }: { value: number; max: number; gold?: boolean }) => <div className={`meter ${gold ? 'gold' : ''}`}><i style={{ width: `${Math.min(100, (value / Math.max(1, max)) * 100)}%` }} /></div>;
/** Loading and error states of a page. */
export const Wait = ({ error, retry }: { error: Failure | null; retry: () => void }) => error ? <div className="card"><Empty icon={AlertTriangle} title={t('Impossible d’afficher cette page')} text={t(error.message)}><Btn look="main" onClick={retry}>{t('Réessayer')}</Btn></Empty></div> : <div className="empty" role="status"><LoaderCircle size={30} className="spin" /><span className="sr">{t('Chargement')}</span></div>;
export const Logo = ({ sub }: { sub?: string }) => <><svg viewBox="60 50 1262 700" aria-hidden="true"><path fill="#cf8f2e" d="M715 52c-22 44-62 76-120 94-170 48-300 116-378 246-42 68-58 140-54 212h22c0-190 100-318 300-390 90-32 180-42 230-124 50 82 140 92 230 124 200 72 290 200 290 390h22c4-72-12-144-54-212-78-130-198-198-368-246-58-18-98-50-120-94z" /><path fill="#e09a2c" d="M715 203c10 56 34 82 92 91-58 9-82 36-92 98-10-62-34-89-96-98 62-9 86-35 96-91z" /><path fill="#d9983a" d="M63 690c90-84 190-76 322-50 98 18 178 2 256-52l46 48c-80 66-172 82-280 72-110-10-210-86-344-18z" /><path fill="currentColor" d="M334 318c30-18 90-22 146-20 60 4 104 40 160 98 120 126 214 236 326 280 116 40 236 14 352-48-90 84-200 124-326 114-136-14-224-88-316-184L455 366v256l-95-17V330zM733 490l150-142c50-44 110-54 176-48l46 18-25 14v292c0 18 10 28 25 38H980c10-10 14-20 14-36V364L795 546z" /></svg><span>MOUNASABATI{sub && <small>{sub}</small>}</span></>;
/** The lobed arch that frames photos. */
const LOBES = 'M0,1 V.44 A.075,.085 0 0 1 .05,.3 A.09,.09 0 0 1 .15,.17 A.1,.09 0 0 1 .3,.08 A.12,.1 0 0 1 .5,0 A.12,.1 0 0 1 .7,.08 A.1,.09 0 0 1 .85,.17 A.09,.09 0 0 1 .95,.3 A.075,.085 0 0 1 1,.44 V1';
export const LobesDef = () => <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true"><clipPath id="lobes" clipPathUnits="objectBoundingBox"><path d={`${LOBES} Z`} /></clipPath></svg>;
export const ArchPhoto = ({ photo }: { photo: string }) => <figure><img src={src(photo)} alt="" /><svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true"><path d={LOBES} fill="none" stroke="#D4AF37" strokeWidth="2" vectorEffect="non-scaling-stroke" /></svg></figure>;

// ---------- fields ----------
interface Wrap { label: string; error?: string; hint?: string }
const Field = ({ id, label, error, hint, children }: Wrap & { id: string; children: ReactNode }) => <div className="field"><label htmlFor={id}>{label}</label>{children}{hint && !error && <span className="hint" id={`${id}-h`}>{hint}</span>}{error && <span className="err" id={`${id}-h`}>{t(error)}</span>}</div>;
const aria = (id: string, p: Wrap) => ({ id, 'aria-invalid': !!p.error, 'aria-describedby': p.error || p.hint ? `${id}-h` : undefined });
export function Input({ label, error, hint, unit, onText, ...p }: Wrap & { unit?: string; onText?: (v: string) => void } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId(), input = <input className="in" {...aria(id, { label, error, hint })} onChange={(e) => onText?.(e.target.value)} {...p} />;
  return <Field {...{ id, label, error, hint }}>{unit ? <div className="suffix">{input}<span>{unit}</span></div> : input}</Field>;
}
export function Area({ label, error, hint, onText, ...p }: Wrap & { onText: (v: string) => void } & TextareaHTMLAttributes<HTMLTextAreaElement>) { const id = useId(); return <Field {...{ id, label, error, hint }}><textarea className="in" {...aria(id, { label, error, hint })} onChange={(e) => onText(e.target.value)} {...p} /></Field>; }
export function Pick({ label, error, hint, options, empty, onText, ...p }: Wrap & { options: readonly (readonly [string, string])[]; empty?: string; onText: (v: string) => void } & SelectHTMLAttributes<HTMLSelectElement>) { const id = useId(); return <Field {...{ id, label, error, hint }}><select className="in" {...aria(id, { label, error, hint })} onChange={(e) => onText(e.target.value)} {...p}>{empty !== undefined && <option value="">{empty}</option>}{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>; }
/** Whole numbers only. An empty box means "no value". */
export const Money = ({ value, onValue, unit = 'MAD', ...p }: Wrap & { value: number | null; onValue: (v: number | null) => void; unit?: string }) => <Input {...p} unit={unit} inputMode="numeric" value={value ?? ''} onText={(v) => { const d = v.replace(/\D/g, '').slice(0, 9); onValue(d ? Number(d) : null); }} />;
export const Switch = ({ on, label, onToggle }: { on: boolean; label: string; onToggle: (v: boolean) => void }) => <button type="button" role="switch" aria-checked={on} className="switch" onClick={() => onToggle(!on)}><i />{label}</button>;
export const SearchBox = ({ value, onText, label }: { value: string; onText: (v: string) => void; label: string }) => <div className="search"><Search size={18} /><input className="in" type="search" aria-label={label} placeholder={label} value={value} onChange={(e) => onText(e.target.value)} /></div>;
export const Tabs = <T extends string>({ value, items, onPick }: { value: T; items: readonly (readonly [T, string, number?])[]; onPick: (v: T) => void }) => <div className="tabs" role="tablist">{items.map(([v, l, n]) => <button key={v} type="button" role="tab" aria-selected={v === value} onClick={() => onPick(v)}>{l}{n !== undefined && <b>{n}</b>}</button>)}</div>;
export const Seg = <T extends string>({ value, items, onPick, label }: { value: T; items: readonly (readonly [T, string])[]; onPick: (v: T) => void; label: string }) => <div className="seg" role="group" aria-label={label}>{items.map(([v, l]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onPick(v)}>{l}</button>)}</div>;
export const same = (a: string, ...b: string[]) => { const f = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); return b.some((x) => f(x).includes(f(a.trim()))); };

// ---------- uploads ----------
export function Drop({ accept, multiple, label, hint, onFiles, busy }: { accept: string; multiple?: boolean; label: string; hint: string; onFiles: (f: File[]) => void; busy?: string }) {
  const input = useRef<HTMLInputElement>(null), [over, setOver] = useState(false);
  return <><button type="button" className={`drop ${over ? 'over' : ''}`} disabled={!!busy} onClick={() => input.current!.click()} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); onFiles([...e.dataTransfer.files]); }}>{busy ? <LoaderCircle className="spin" /> : <ImagePlus color="#7A0F3C" />}<span>{busy || label}</span><small>{hint}</small></button><input ref={input} type="file" accept={accept} multiple={multiple} hidden onChange={(e) => { onFiles([...(e.target.files ?? [])]); e.target.value = ''; }} /></>;
}
export function PhotoField({ label, value, error, ratio = '16 / 9', onRef }: { label: string; value: string; error?: string; ratio?: string; onRef: (ref: string) => void }) {
  const [busy, setBusy] = useState('');
  const take = async ([f]: File[]) => { if (!f) return; setBusy(t('Envoi…')); try { const r = await upload(f, 'media', (p) => setBusy(`${t('Envoi…')} ${Math.round(p * 100)} %`)); if (r.kind !== 'image') throw new Failure('Choisissez une photo.'); onRef(r.ref); } catch (e) { say(e); } setBusy(''); };
  return <div className="field"><span className="label">{label}</span>{value ? <div className="pic" style={{ aspectRatio: ratio }}><img src={src(value)} alt="" /><button type="button" className="x" aria-label={t('Retirer la photo')} title={t('Retirer la photo')} onClick={() => onRef('')}><Trash2 size={16} /></button></div> : <Drop accept="image/jpeg,image/png,image/webp" label={t('Choisir une photo')} hint={t('JPG, PNG ou WebP')} busy={busy} onFiles={take} />}{error && <span className="err">{t(error)}</span>}</div>;
}

// ---------- dialogs and messages ----------
export function Modal({ title, look = '', onClose, footer, children, head }: { title: string; look?: 'wide' | 'side' | 'full' | ''; onClose: () => void; footer?: ReactNode; children: ReactNode; head?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId();
  useEffect(() => { const d = ref.current!, back = document.activeElement as HTMLElement | null; d.showModal(); document.documentElement.style.overflow = 'hidden'; return () => { d.close(); if (!document.querySelector('dialog[open]')) document.documentElement.style.overflow = ''; back?.focus?.({ preventScroll: true }); }; }, []);
  return <dialog ref={ref} className={look === 'side' || look === 'full' ? look : `modal ${look}`} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); if (e.target === e.currentTarget) onClose(); }}><header><h2 id={id} className="cut">{title}</h2>{head}<IconBtn icon={X} label={t('Fermer')} onClick={onClose} /></header><div className="body">{children}</div>{footer && <footer>{footer}</footer>}</dialog>;
}
/** Asks before something that cannot be undone. */
export const ask = (o: { title: string; text: string; action: string; danger?: boolean }) => new Promise<boolean>((resolve) => {
  const host = document.body.appendChild(document.createElement('div')), root = createRoot(host);
  const end = (v: boolean) => { resolve(v); root.unmount(); host.remove(); };
  root.render(<Modal title={o.title} onClose={() => end(false)} footer={<><Btn onClick={() => end(false)}>{t('Annuler')}</Btn><Btn look={o.danger ? 'main danger' : 'main'} onClick={() => end(true)}>{o.action}</Btn></>}><p>{o.text}</p></Modal>);
});
let toasts: { id: number; text: string; bad: boolean }[] = [];
const toastListeners = new Set<() => void>();
/** Shows a short message. Give it a caught error to show what went wrong. */
export function say(what: unknown, bad = what instanceof Error) {
  const id = Date.now() + Math.random();
  const text = what instanceof Failure && what.code === 'plan' ? t('Votre plan ne permet pas d’aller plus loin. Changez de plan pour continuer.') : what instanceof Error ? t(what instanceof Failure ? what.message : 'Un problème est survenu de notre côté. Réessayez dans un instant.') : String(what);
  if (what instanceof Error && !(what instanceof Failure)) console.error(what);
  const refresh = () => toastListeners.forEach((f) => f());
  toasts = [...toasts.slice(-2), { id, text, bad }]; refresh();
  setTimeout(() => { toasts = toasts.filter((x) => x.id !== id); refresh(); }, bad ? 6500 : 3800);
}
export function Toasts() {
  const list = useSyncExternalStore((f) => { toastListeners.add(f); return () => toastListeners.delete(f); }, () => toasts), ref = useRef<HTMLDivElement>(null);
  // Shown in the top layer, so it stays visible over an open dialog.
  useEffect(() => { const e = ref.current!; if (e.matches(':popover-open')) e.hidePopover(); if (list.length) e.showPopover(); }, [list]);
  return <div ref={ref} popover="manual" className="toasts" role="status">{list.map((x) => <div key={x.id} className={`toast ${x.bad ? 'bad' : ''}`}>{x.bad ? <AlertTriangle size={18} /> : <CheckCircle2 size={18} />}{x.text}</div>)}</div>;
}
/** Runs an action once at a time and reports its error. */
export function useAct() {
  const [busy, setBusy] = useState(false), [fields, setFields] = useState<Record<string, string>>({});
  const run = async (f: () => Promise<unknown>) => { if (busy) return false; setBusy(true); setFields({}); toasts = toasts.filter((x) => !x.bad); toastListeners.forEach((l) => l()); try { await f(); return true; } catch (e) { if (e instanceof Failure) setFields(e.fields ?? {}); say(e); return false; } finally { setBusy(false); } };
  return { busy, fields, run };
}

// ---------- labels ----------
type Tag = readonly [string, string];
export const ITEM: Record<Service['status'], Tag> = { draft: ['Brouillon', ''], pending: ['En attente de validation', 'ambre'], published: ['Publié', 'vert'], rejected: ['À corriger', 'rouge'] };
export const ASK: Record<Inquiry['status'], Tag> = { new: ['Nouvelle', 'rose'], in_progress: ['En cours', 'ambre'], quote_sent: ['Devis envoyé', 'bleu'], accepted: ['Acceptée', 'vert'], rejected: ['Refusée', 'rouge'], completed: ['Terminée', ''] };
export const CHECKED: Record<Provider['verification'], Tag> = { not_submitted: ['Non envoyé', ''], under_review: ['En cours d’examen', 'ambre'], verified: ['Vérifié', 'vert'], more_documents: ['Documents à compléter', 'ambre'], rejected: ['Refusé', 'rouge'] };
export const SUB: Record<Subscription['status'], Tag> = { pending: ['En attente d’activation', 'ambre'], trial: ['Mois offert', 'or'], active: ['Actif', 'vert'], cancelled: ['Terminé', 'rouge'] };
export const Status = ({ of, value }: { of: Record<string, Tag>; value: string }) => <Badge tone={of[value][1]}>{t(of[value][0])}</Badge>;
