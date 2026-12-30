import { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api, DEMO_MODE, Failure, whenSignedOut } from './api';
import { setLocale, t, type Locale } from './i18n';
import { Billing, SubscriptionPage } from './pages/billing';
import { Admin } from './pages/admin';
import { Auth } from './pages/auth';
import { Calendar } from './pages/calendar';
import { Clients } from './pages/clients';
import { Dashboard } from './pages/dashboard';
import { Gallery } from './pages/gallery';
import { Help, Notifications, Settings } from './pages/account';
import { Offers } from './pages/offers';
import { Profile } from './pages/profile';
import { PublicPage, Tracking } from './pages/public';
import { Requests } from './pages/requests';
import { Statistics } from './pages/stats';
import { Shell, SpaceProvider, type Me, type User } from './shell';
import { Btn, go, LobesDef, Modal, say, Toasts, useView, Wait, type View } from './ui';
import './style.css';

const remembered = () => { try { return localStorage.getItem('mn-langue') as Locale | null; } catch { return null; } };
const PAGES: Record<View, () => React.ReactNode> = { tableau: () => <Dashboard />, profil: () => <Profile tab="profil" />, verification: () => <Profile tab="verification" />, services: () => <Offers key="s" kind="services" />, packs: () => <Offers key="p" kind="packages" />, galerie: () => <Gallery />, demandes: () => <Requests />, clients: () => <Clients />, disponibilites: () => <Calendar />, statistiques: () => <Statistics />, abonnement: () => <SubscriptionPage />, facturation: () => <Billing />, parametres: () => <Settings />, aide: () => <Help />, notifications: () => <Notifications /> };
const demoLogin = async (who: 'provider' | 'admin') => (import.meta.env.MODE === 'demo' ? (await import('./transport-demo')).demoLogin(who) : Promise.reject(new Error('demo')));

function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined), [locale, setL] = useState<Locale>(remembered() ?? 'fr'), [path] = DEMO_MODE ? [[] as string[]] : [location.pathname.split('/').filter(Boolean)];
  setLocale(locale);
  // The store opens /inscription, /connexion and /p/… in the visitor's language.
  useEffect(() => { const l = new URLSearchParams(location.search).get('langue'); if (DEMO_MODE || !(l === 'fr' || l === 'ar' || l === 'en')) return; language(l); const rest = new URL(location.href); rest.searchParams.delete('langue'); history.replaceState(null, '', rest); }, []);
  const language = useCallback((l: Locale) => { setL(l); try { localStorage.setItem('mn-langue', l); } catch { /* private window */ } }, []);
  const enter = useCallback((u: User | null) => { if (u && !DEMO_MODE && /^\/(inscription|connexion)/.test(location.pathname)) history.replaceState(null, '', '/' + location.hash); setUser(u); if (u && !remembered()) setL(u.locale); }, []);
  const demo = async (who: 'provider' | 'admin') => enter((await demoLogin(who)).data.user);
  const logout = async () => { await api('POST', '/auth/logout').catch(say); go('tableau'); setUser(null); };
  const isPublic = path[0] === 'p' || path[0] === 'suivi' || path[0] === 'nouveau-mot-de-passe';
  useEffect(() => { if (isPublic) return; whenSignedOut(() => setUser(null)); if (DEMO_MODE) void demo('provider'); else api('GET', '/auth/me').then((r) => enter(r.user), () => setUser(null)); }, []);
  const save = (l: Locale) => { language(l); if (user?.role === 'provider') api('PATCH', '/settings', { locale: l }).catch(say); };
  let page;
  if (path[0] === 'p') page = <PublicPage slug={path[1]} />;
  else if (path[0] === 'suivi') page = <Tracking token={path[1]} />;
  else if (path[0] === 'nouveau-mot-de-passe') page = <Auth start="reset" token={path[1]} onUser={enter} language={language} />;
  else if (user === undefined) page = <Wait error={null} retry={() => {}} />;
  else if (!user) page = <Auth start={path[0] === 'inscription' ? 'signup' : 'login'} onUser={enter} onDemo={demo} language={language} />;
  else if (user.role === 'admin') page = <Admin onLogout={logout} language={language} onProvider={() => demo('provider')} />;
  else page = <Portal key={user.id} user={user} setUser={setUser} logout={logout} language={save} onAdmin={() => demo('admin')} />;
  return <div key={locale} style={{ minHeight: '100%' }}><LobesDef />{page}<Toasts /></div>;
}

function Portal({ user, setUser, logout, language, onAdmin }: { user: User; setUser: (u: User) => void; logout: () => void; language: (l: Locale) => void; onAdmin: () => void }) {
  const [me, setMe] = useState<Me | null>(null), [error, setError] = useState<Failure | null>(null), [preview, setPreview] = useState(false), [track, setTrack] = useState(''), [view] = useView();
  const reload = useCallback(async () => { try { setMe(await api<Me>('GET', '/me')); setError(null); } catch (e) { setError(e as Failure); } }, []);
  useEffect(() => { void reload(); const timer = setInterval(() => { if (!document.hidden) void reload(); }, 60_000), open = (e: Event) => setTrack((e as CustomEvent<string>).detail); addEventListener('suivi', open); return () => { clearInterval(timer); removeEventListener('suivi', open); }; }, [reload]);
  useEffect(() => { if (me) document.title = `${me.provider.name}, ${t('Espace prestataire')}`; }, [me?.provider.name]);
  if (!me) return <main><Wait error={error} retry={reload} />{error && <div><Btn onClick={logout}>{t('Déconnexion')}</Btn></div>}</main>;
  return <SpaceProvider value={{ me, user, reload, preview: () => setPreview(true), logout, language, setUser }}><Shell onAdmin={onAdmin}>{PAGES[view]()}</Shell>
    {preview && <Modal look="full" title={me.live ? t('Votre page, comme vos clients la voient') : t('Votre page n’est pas encore en ligne')} onClose={() => { setPreview(false); void reload(); }}><div className="bleed"><PublicPage preview /></div></Modal>}
    {track && <Modal look="full" title={t('La page que reçoit le client')} onClose={() => setTrack('')}><div className="bleed"><Tracking token={track} onChange={reload} /></div></Modal>}
  </SpaceProvider>;
}
createRoot(document.getElementById('app')!).render(<App />);
