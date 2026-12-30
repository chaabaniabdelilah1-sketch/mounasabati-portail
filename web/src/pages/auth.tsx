import { ArrowLeft, LogIn, MailCheck, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { CATEGORIES, PLANS, type PlanId } from '../../../core/schema.ts';
import { api, DEMO_MODE } from '../api';
import { getLocale, mad, t, type Locale } from '../i18n';
import { LanguagePick, type User } from '../shell';
import { ArchPhoto, Btn, Input, Logo, Note, Pick, say, useAct } from '../ui';
import { options } from './profile';
import { cityOptions } from './requests';

type Screen = 'login' | 'signup' | 'forgot' | 'reset';
export function Auth({ start = 'login', token = '', onUser, onDemo, language }: { start?: Screen; token?: string; onUser: (u: User) => void; onDemo?: (who: 'provider' | 'admin') => void; language: (l: Locale) => void }) {
  const [screen, setScreen] = useState<Screen>(start), [sent, setSent] = useState(false), { busy, fields: e, run } = useAct();
  // The store's plan buttons open /inscription?plan=pro&code=…
  const [f, setF] = useState(() => { const asked = new URLSearchParams(DEMO_MODE ? '' : location.search), plan = asked.get('plan') ?? ''; return { business: '', name: '', email: '', password: '', phone: '', category: '', city: 'Casablanca', plan: (plan in PLANS ? plan : 'starter') as PlanId, promo: (asked.get('code') ?? '').slice(0, 40), terms: false }; });
  const text = (k: 'business' | 'name' | 'email' | 'password' | 'phone' | 'category' | 'city' | 'promo') => ({ value: f[k], error: e[k], onText: (v: string) => setF({ ...f, [k]: v }) });
  const move = (s: Screen) => { setSent(false); setScreen(s); };
  const submit = (ev: React.FormEvent) => { ev.preventDefault(); void run(async () => {
    if (screen === 'login') onUser((await api('POST', '/auth/login', { email: f.email, password: f.password })).user);
    if (screen === 'signup') onUser((await api('POST', '/auth/signup', { ...f, locale: getLocale() })).user);
    if (screen === 'forgot') { await api('POST', '/auth/forgot', { email: f.email }); setSent(true); }
    if (screen === 'reset') { await api('POST', '/auth/reset', { token, password: f.password }); history.replaceState(null, '', '/'); say(t('Mot de passe changé. Connectez-vous.')); move('login'); }
  }); };
  const title = { login: t('Connexion'), signup: t('Créer votre espace prestataire'), forgot: t('Mot de passe oublié'), reset: t('Nouveau mot de passe') }[screen];
  return <div className="auth"><aside><span className="brand"><Logo sub={t('Espace prestataire')} /></span><div style={{ display: 'grid', gridTemplateRows: 'auto minmax(0, 1fr)', gap: 30 }}><h2>{t('Votre entreprise, vos services et vos clients dans un seul espace.')}</h2><ArchPhoto photo="/demo/arche-jardin.jpg" /></div></aside>
    <section><span className="brand"><Logo sub={t('Espace prestataire')} /></span><div className="lang"><LanguagePick onPick={language} /></div><h1>{title}</h1>
      {DEMO_MODE && onDemo && screen === 'login' && <div className="choices stack"><Note>{t('Démo : entrez sans mot de passe pour essayer.')}</Note><div className="row"><Btn look="main" onClick={() => onDemo('provider')}>{t('Entrer comme prestataire')}</Btn><Btn onClick={() => onDemo('admin')}>{t('Entrer comme équipe MOUNASABATI')}</Btn></div></div>}
      {sent ? <div className="choices stack"><Note tone="vert" icon={MailCheck}>{t('Si un compte existe avec cette adresse, un lien valable 1 heure vient de partir. Regardez aussi vos indésirables.')}</Note><Btn icon={ArrowLeft} onClick={() => move('login')}>{t('Retour à la connexion')}</Btn></div>
        : <form className="form" onSubmit={submit} noValidate>
          {screen === 'signup' && <><Input label={t('Nom de l’entreprise')} autoComplete="organization" {...text('business')} /><div className="two"><Pick label={t('Catégorie principale')} empty={t('Choisir')} options={options(CATEGORIES)} {...text('category')} /><Pick label={t('Ville')} options={cityOptions()} {...text('city')} /><Input label={t('Votre nom')} autoComplete="name" {...text('name')} /><Input label={t('Téléphone')} type="tel" dir="ltr" autoComplete="tel" {...text('phone')} /></div></>}
          {screen !== 'reset' && <Input label={t('Email')} type="email" dir="ltr" autoComplete="username" {...text('email')} />}
          {screen !== 'forgot' && <Input label={screen === 'reset' ? t('Nouveau mot de passe') : t('Mot de passe')} type="password" autoComplete={screen === 'login' ? 'current-password' : 'new-password'} hint={screen === 'login' ? undefined : t('8 caractères au moins')} {...text('password')} />}
          {screen === 'signup' && <><fieldset><legend>{t('Votre plan')}</legend><div className="chips">{(Object.keys(PLANS) as PlanId[]).map((id) => <button key={id} type="button" className="chip" aria-pressed={f.plan === id} onClick={() => setF({ ...f, plan: id })}>{PLANS[id].name}, {mad(PLANS[id].price)}</button>)}</div><p className="small muted" style={{ marginTop: 8 }}>{t('Prix par mois. Aucun paiement maintenant, vous pouvez changer plus tard.')}</p></fieldset><Input label={t('Code promo (facultatif)')} dir="ltr" autoCapitalize="characters" {...text('promo')} /><div className="field"><label className="check"><input type="checkbox" checked={f.terms} onChange={(x) => setF({ ...f, terms: x.target.checked })} />{t('J’accepte les conditions de MOUNASABATI.')}</label>{e.terms && <span className="err">{t(e.terms)}</span>}</div></>}
          <Btn type="submit" look="main" busy={busy} icon={screen === 'signup' ? UserPlus : screen === 'login' ? LogIn : undefined}>{{ login: t('Se connecter'), signup: t('Créer mon espace'), forgot: t('Recevoir le lien'), reset: t('Enregistrer') }[screen]}</Btn>
          <div className="row between">{screen === 'login' ? <><Btn look="plain sm" onClick={() => move('forgot')}>{t('Mot de passe oublié ?')}</Btn><Btn look="plain sm" onClick={() => move('signup')}>{t('Créer un espace')}</Btn></> : <Btn look="plain sm" icon={ArrowLeft} onClick={() => move('login')}>{t('Retour à la connexion')}</Btn>}</div>
        </form>}
    </section></div>;
}
