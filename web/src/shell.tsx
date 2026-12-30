import { BadgeHelp, BarChart3, Bell, CalendarDays, CreditCard, Eye, Images, LayoutDashboard, LogOut, Menu, MessageSquare, MessageSquareQuote, Package, ReceiptText, Settings, Sparkles, Store, UserRound, Users, type LucideIcon } from 'lucide-react';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Notification, Provider, Subscription } from '../../core/schema.ts';
import { api, DEMO_MODE, useLoad } from './api';
import { ago, getLocale, LANGUAGES, t, type Locale } from './i18n';
import { notice } from './texts';
import { Avatar, Btn, go, IconBtn, Logo, say, useView, type View } from './ui';

export interface User { id: string; email: string; name: string; role: 'provider' | 'admin'; locale: Locale }
export interface Me { provider: Provider; subscription: Subscription; live: boolean; counts: { notifications: number; messages: number; inquiries: number; services: number; media: number } }
export interface Space { me: Me; user: User; reload: () => Promise<void>; preview: () => void; logout: () => void; language: (l: Locale) => void; setUser: (u: User) => void }
const Ctx = createContext<Space>(null as never);
export const SpaceProvider = Ctx.Provider;
export const useSpace = () => useContext(Ctx);

const NAV: [View | 'sortie', string, LucideIcon, boolean?][] = [
  ['tableau', 'Tableau de bord', LayoutDashboard], ['profil', 'Mon profil entreprise', Store, true], ['services', 'Mes services et produits', Sparkles], ['packs', 'Mes packs et offres', Package], ['galerie', 'Galerie média', Images],
  ['demandes', 'Demandes de devis', MessageSquareQuote, true], ['clients', 'Mes clients', Users], ['disponibilites', 'Disponibilités', CalendarDays], ['statistiques', 'Statistiques', BarChart3],
  ['abonnement', 'Mon abonnement', CreditCard, true], ['facturation', 'Facturation', ReceiptText], ['parametres', 'Paramètres', Settings], ['aide', 'Centre d’aide', BadgeHelp], ['sortie', 'Déconnexion', LogOut],
];

/** A panel under a button: closes on Escape and on a click elsewhere. */
export function Pop({ button, children }: { button: (toggle: () => void, open: boolean) => ReactNode; children: (close: () => void) => ReactNode }) {
  const [open, set] = useState(false), ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: Event) => { if (!ref.current?.contains(e.target as Node)) set(false); }, esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { set(false); ref.current?.querySelector('button')?.focus(); } };
    document.addEventListener('pointerdown', out); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', out); document.removeEventListener('keydown', esc); };
  }, [open]);
  return <div className="pop" ref={ref}>{button(() => set(!open), open)}{open && <div className="panel">{children(() => set(false))}</div>}</div>;
}

export function NoticeLine({ n, onOpen }: { n: Notification; onOpen: () => void }) {
  const { icon: I, title, text } = notice(n);
  return <button type="button" className="line" onClick={onOpen}><span className="arch"><I size={18} /></span><span className="t grow"><strong>{!n.seen && <i className="unread" aria-label={t('Non lu')} />}{title}</strong><span className="small muted" style={{ display: 'block' }}><bdi>{text}</bdi></span><span className="small muted">{ago(n.created_at)}</span></span></button>;
}
function Bellbox({ count }: { count: number }) {
  const { reload } = useSpace();
  return <Pop button={(toggle, open) => <IconBtn icon={Bell} label={t('Notifications')} aria-expanded={open} onClick={toggle}>{count > 0 && <span className="dot">{count}</span>}</IconBtn>}>{(close) => <BellList close={close} reload={reload} />}</Pop>;
}
function BellList({ close, reload }: { close: () => void; reload: () => Promise<void> }) {
  const { data } = useLoad<{ items: Notification[] }>('/notifications');
  const open = async (n: Notification) => { close(); go(n.link); if (!n.seen) { await api('POST', '/notifications/seen', { ids: [n.id] }).catch(say); void reload(); } };
  return <><header><h3>{t('Notifications')}</h3><Btn look="plain sm" onClick={() => { close(); go('notifications'); }}>{t('Tout voir')}</Btn></header><ul className="list" style={{ padding: 16, maxHeight: 420, overflowY: 'auto' }}>{data?.items.slice(0, 6).map((n) => <li key={n.id}><NoticeLine n={n} onOpen={() => open(n)} /></li>)}{data && !data.items.length && <li className="muted">{t('Aucune notification pour le moment.')}</li>}</ul></>;
}
export const LanguagePick = ({ onPick }: { onPick: (l: Locale) => void }) => <div className="seg" role="group" aria-label={t('Langue')}>{LANGUAGES.map(([l, name]) => <button key={l} type="button" lang={l} aria-pressed={getLocale() === l} onClick={() => onPick(l)}><bdi>{name}</bdi></button>)}</div>;

export function DemoBar({ action, onAction }: { action?: string; onAction?: () => void }) {
  return <div className="demo"><span>{t('Démo : entreprise, clients et chiffres fictifs. Vos essais disparaissent quand la page se ferme.')}</span>{action && <button type="button" onClick={onAction}>{action}</button>}</div>;
}
export function Shell({ children, onAdmin }: { children: ReactNode; onAdmin: () => void }) {
  const { me, user, preview, logout, language } = useSpace(), [view] = useView(), [open, setOpen] = useState(false);
  const { provider, counts } = me, asks = counts.inquiries + counts.messages, shown = view === 'verification' ? 'profil' : view;
  const pick = (v: View | 'sortie') => { setOpen(false); if (v === 'sortie') logout(); else go(v); };
  return <div className="app">
    {open && <div className="veil" onClick={() => setOpen(false)} />}
    <nav className={`nav ${open ? 'open' : ''}`} aria-label={t('Menu principal')}>
      <a className="brand" href="#tableau" onClick={(e) => { e.preventDefault(); pick('tableau'); }}><Logo sub={t('Espace prestataire')} /></a>
      <ul>{NAV.map(([v, label, I, gap]) => <li key={v} className={gap ? 'gap' : ''}><button type="button" title={t(label)} aria-current={shown === v ? 'page' : undefined} onClick={() => pick(v)}><span className="arch"><I size={17} /></span><span>{t(label)}</span>{v === 'demandes' && asks > 0 && <b className="count">{asks}</b>}</button></li>)}</ul>
    </nav>
    <div>
      {DEMO_MODE && <DemoBar action={t('Voir l’écran de l’équipe MOUNASABATI')} onAction={onAdmin} />}
      <div className="top">
        <IconBtn className="menu-btn" icon={Menu} label={t('Ouvrir le menu')} onClick={() => setOpen(true)} />
        <a className="brand" href="#tableau" onClick={(e) => { e.preventDefault(); go('tableau'); }}><Logo /></a>
        <p className="hello cut">{t('Bienvenue,')} <strong><bdi>{provider.name}</bdi></strong></p>
        <Bellbox count={counts.notifications} />
        <IconBtn icon={MessageSquare} label={t('Messages')} onClick={() => go('demandes:messages')}>{counts.messages > 0 && <span className="dot">{counts.messages}</span>}</IconBtn>
        <IconBtn className="wide-only" icon={BadgeHelp} label={t('Centre d’aide')} onClick={() => go('aide')} />
        <Btn icon={Eye} onClick={preview}>{t('Voir mon profil public')}</Btn>
        <Pop button={(toggle, o) => <button type="button" className="icon" aria-expanded={o} aria-label={t('Mon compte')} onClick={toggle}><Avatar provider={provider} /></button>}>{(close) => <><header><div><strong><bdi>{provider.name}</bdi></strong><div className="small muted ltr">{user.email}</div></div></header><div className="menu"><button type="button" onClick={() => { close(); preview(); }}><Eye size={18} />{t('Voir mon profil public')}</button><button type="button" onClick={() => { close(); go('profil'); }}><UserRound size={18} />{t('Mon profil entreprise')}</button><button type="button" onClick={() => { close(); go('parametres'); }}><Settings size={18} />{t('Paramètres')}</button><button type="button" className="danger" onClick={logout}><LogOut size={18} />{t('Déconnexion')}</button><div style={{ padding: '8px 12px' }}><LanguagePick onPick={language} /></div></div></>}</Pop>
      </div>
      <main>{children}</main>
    </div>
    <nav className="tabbar" aria-label={t('Raccourcis')}>{([['tableau', 'Accueil', LayoutDashboard], ['demandes', 'Demandes', MessageSquareQuote], ['services', 'Services', Sparkles], ['disponibilites', 'Agenda', CalendarDays]] as const).map(([v, label, I]) => <button key={v} type="button" aria-current={view === v ? 'page' : undefined} onClick={() => go(v)}><I size={21} />{t(label)}{v === 'demandes' && asks > 0 && <span className="dot">{asks}</span>}</button>)}<button type="button" onClick={() => setOpen(true)}><Menu size={21} />{t('Plus')}</button></nav>
  </div>;
}
