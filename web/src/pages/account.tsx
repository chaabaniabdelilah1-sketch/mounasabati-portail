import { Bell, CheckCheck, Eye, KeyRound, Phone, Save } from 'lucide-react';
import { useState } from 'react';
import type { Notification } from '../../../core/schema.ts';
import { api, useLoad } from '../api';
import { PHONES } from '../config';
import { t } from '../i18n';
import { LanguagePick, NoticeLine, useSpace } from '../shell';
import { notice } from '../texts';
import { Btn, Empty, go, Head, Input, same, say, SearchBox, Switch, Tabs, useAct, Wait } from '../ui';

const PREFS = [['email_inquiry', 'Nouvelle demande de devis'], ['email_message', 'Réponse d’un client'], ['email_review', 'Publication validée ou à corriger']] as const;
export function Settings() {
  const { me, user, reload, language, setUser } = useSpace(), [name, setName] = useState(user.name), [p, setP] = useState({ current: '', password: '', again: '' }), save = useAct(), pass = useAct();
  const pref = async (k: string, v: boolean) => { try { await api('PATCH', '/settings', { prefs: { ...me.provider.prefs, [k]: v } }); await reload(); } catch (e) { say(e); } };
  const change = (e: React.FormEvent) => { e.preventDefault(); if (p.password !== p.again) return say(t('Les deux nouveaux mots de passe sont différents.'), true); void pass.run(async () => { await api('POST', '/settings/password', { current: p.current, password: p.password }); setP({ current: '', password: '', again: '' }); say(t('Mot de passe changé. Vos autres appareils sont déconnectés.')); }); };
  return <><Head title={t('Paramètres')} /><div className="two" style={{ gap: 20 }}>
    <section className="card form"><h2>{t('Compte')}</h2><Input label={t('Votre nom')} value={name} error={save.fields.name} onText={setName} /><Input label={t('Email de connexion')} value={user.email} readOnly dir="ltr" style={{ background: 'var(--beige)' }} /><div><Btn look="main" icon={Save} busy={save.busy} disabled={name === user.name} onClick={() => save.run(async () => { const r = await api('PATCH', '/settings', { name }); setUser(r.user); say(t('Enregistré')); })}>{t('Enregistrer')}</Btn></div></section>
    <section className="card form"><h2>{t('Langue')}</h2><p className="muted">{t('Elle change les menus et les boutons. Vos textes restent comme vous les avez écrits.')}</p><div><LanguagePick onPick={language} /></div></section>
    <section className="card form"><h2>{t('Alertes par email')}</h2><div>{PREFS.map(([k, l]) => <div key={k}><Switch on={me.provider.prefs[k] !== false} label={t(l)} onToggle={(v) => pref(k, v)} /></div>)}</div></section>
    <form className="card form" onSubmit={change}><h2>{t('Mot de passe')}</h2><input type="email" autoComplete="username" value={user.email} readOnly hidden />{([['current', 'Mot de passe actuel', 'current-password'], ['password', 'Nouveau mot de passe', 'new-password'], ['again', 'Répétez le nouveau mot de passe', 'new-password']] as const).map(([k, l, a]) => <Input key={k} type="password" autoComplete={a} label={t(l)} value={p[k]} error={pass.fields[k]} hint={k === 'password' ? t('8 caractères au moins') : undefined} onText={(v) => setP({ ...p, [k]: v })} />)}<div><Btn type="submit" look="main" icon={KeyRound} busy={pass.busy} disabled={!p.current || !p.password}>{t('Changer le mot de passe')}</Btn></div></form>
  </div></>;
}

const FAQ = [
  ['Comment publier un service ?', 'Ouvrez « Mes services et produits », ajoutez un titre, une description, un prix et une photo, puis envoyez-le pour validation. L’équipe MOUNASABATI le vérifie avant la mise en ligne.', 'services'],
  ['Puis-je publier plusieurs services sous une seule entreprise ?', 'Oui. Chaque service a ses photos, son prix et son statut. Le plan Starter en permet 5, le plan Pro 20, et le plan Premium n’a pas de limite.', 'services'],
  ['Quelle différence entre un service et un pack ?', 'Un service se réserve seul. Un pack réunit plusieurs services à un seul prix, avec une remise et une durée si vous le souhaitez.', 'packs'],
  ['Comment répondre à une demande de devis ?', 'Ouvrez la demande, écrivez votre réponse ou envoyez un devis avec un montant. Le client reçoit un lien pour lire, répondre et accepter.', 'demandes'],
  ['Qui voit mes clients et mes chiffres ?', 'Vous, et l’équipe MOUNASABATI pour l’assistance. Un autre prestataire n’a jamais accès à votre espace.', 'clients'],
  ['Pourquoi vérifier mon entreprise ?', 'Un badge « Vérifié » apparaît sur votre page. Il faut un document d’entreprise et une pièce d’identité. Ils restent privés.', 'verification'],
  ['Comment changer de plan ?', 'Choisissez le plan dans « Mon abonnement ». L’équipe vous contacte pour l’activer. Aucun paiement n’est pris en ligne pour le moment.', 'abonnement'],
] as const;
export function Help() {
  const [q, setQ] = useState(''), list = FAQ.filter(([a, b]) => !q || same(q, t(a), t(b)));
  return <><Head title={t('Centre d’aide')} text={t('Les réponses aux questions les plus courantes.')} /><div className="tools"><SearchBox value={q} onText={setQ} label={t('Chercher dans l’aide')} /></div><div className="cols"><section className="card faq">{list.map(([a, b, v]) => <details key={a}><summary>{t(a)}</summary><p>{t(b)}</p><Btn look="sm" style={{ marginBottom: 16 }} onClick={() => go(v)}>{t('Ouvrir cette page')}</Btn></details>)}{!list.length && <p className="muted">{t('Aucune réponse trouvée. Appelez-nous, on vous aide.')}</p>}</section>
    <section className="card plan-now stack"><h2>{t('Parler à l’équipe')}</h2><p className="muted">{t('Une question sur votre page, votre plan ou la vérification ?')}</p>{PHONES.map((n) => <a key={n} className="btn night" href={`tel:+212${n.replace(/\D/g, '').slice(1)}`}><Phone size={18} /><span className="ltr">{n}</span></a>)}</section></div></>;
}

export function Notifications() {
  const { reload: refresh } = useSpace(), { data, error, reload } = useLoad<{ items: Notification[] }>('/notifications'), [f, setF] = useState<'tout' | 'demandes' | 'compte' | 'annonces'>('tout');
  if (!data) return <Wait error={error} retry={reload} />;
  const { items } = data, shown = items.filter((n) => f === 'tout' || notice(n).group === f), seen = async (ids: string[] | null) => { try { await api('POST', '/notifications/seen', { ids }); await Promise.all([reload(), refresh()]); } catch (e) { say(e); } };
  return <><Head title={t('Notifications')}><Btn icon={CheckCheck} disabled={items.every((n) => n.seen)} onClick={() => seen(null)}>{t('Tout marquer comme lu')}</Btn></Head><Tabs value={f} onPick={setF} items={[['tout', t('Toutes'), items.length], ['demandes', t('Clients')], ['compte', t('Compte')], ['annonces', t('Annonces')]]} />
    <section className="card">{shown.length ? <ul className="list">{shown.map((n) => <li key={n.id}><NoticeLine n={n} onOpen={() => { if (!n.seen) void seen([n.id]); go(n.link); }} />{!n.seen && <Btn look="plain sm" icon={Eye} onClick={() => seen([n.id])}>{t('Lu')}</Btn>}</li>)}</ul> : <Empty icon={Bell} title={t('Rien de nouveau')} text={t('Demandes, messages, validations et annonces arrivent ici.')} />}</section></>;
}
