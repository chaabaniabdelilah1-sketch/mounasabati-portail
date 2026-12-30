import { Check, Download, ReceiptText, ShieldCheck } from 'lucide-react';
import { PLANS, type Invoice, type PlanId, type Subscription } from '../../../core/schema.ts';
import { api, openFile, useLoad } from '../api';
import { date, mad, num, t } from '../i18n';
import { useSpace } from '../shell';
import { ask, Badge, Btn, Empty, go, Head, Meter, Note, say, Status, SUB, useAct, Wait } from '../ui';

interface Data { subscription: Subscription; invoices: Invoice[]; usage: { services: number; media: number } }
const BILL: Record<Invoice['status'], readonly [string, string]> = { paid: ['Payée', 'vert'], due: ['À payer', 'ambre'], offered: ['Offerte', 'or'] };
const NoPayment = () => <Note icon={ShieldCheck}>{t('Aucun paiement en ligne pour le moment. L’équipe MOUNASABATI vous contacte pour chaque changement de plan, rien n’est débité ici.')}</Note>;

export function SubscriptionPage() {
  const { reload: refresh } = useSpace(), { data, error, reload } = useLoad<Data>('/subscription'), { busy, run } = useAct();
  if (!data) return <Wait error={error} retry={reload} />;
  const { subscription: s, usage } = data, now = PLANS[s.plan];
  const act = (body: object, text: string) => run(async () => { await api('POST', '/subscription', body); await Promise.all([reload(), refresh()]); say(text); });
  const change = async (id: PlanId) => { const p = PLANS[id]; if (await ask({ title: t('Demander le plan {plan} ?', { plan: p.name }), text: t('Prix : {price} par mois. L’équipe MOUNASABATI vous contacte pour l’activer. Rien n’est débité maintenant.', { price: mad(p.price) }), action: t('Envoyer la demande') })) await act({ action: 'change', plan: id }, t('Demande envoyée')); };
  const cancel = async () => { if (await ask({ title: t('Annuler votre abonnement ?'), text: s.renews_at ? t('Votre page reste en ligne jusqu’au {date}, puis elle n’est plus visible. Vos contenus sont gardés.', { date: date(s.renews_at) }) : t('Votre page ne sera pas publiée. Vos contenus sont gardés.'), action: t('Annuler l’abonnement'), danger: true })) await act({ action: 'cancel' }, t('Abonnement annulé')); };
  return <>
    <Head title={t('Mon abonnement')} />
    <section className="card plan-now"><div className="row between" style={{ alignItems: 'flex-start', gap: 28 }}><div className="stack grow" style={{ gap: 10, flexBasis: 280 }}><div className="row"><h2 style={{ fontSize: 28 }}>{t('Plan {plan}', { plan: now.name })}</h2><Status of={SUB} value={s.status} /></div><p style={{ fontSize: 17 }}>{t('{price} par mois', { price: mad(now.price) })}</p><p className="muted">{s.status === 'pending' ? t('L’équipe MOUNASABATI va activer votre espace. Vous pouvez déjà tout préparer.') : s.renews_at ? t(s.cancel_at_end ? 'Votre abonnement s’arrête le {date}.' : s.status === 'cancelled' ? 'Terminé le {date}.' : 'Prochain renouvellement le {date}.', { date: date(s.renews_at) }) : ''}</p></div>
      <div className="stack grow" style={{ flexBasis: 260 }}>{([['Services', usage.services, now.services], ['Photos et vidéos', usage.media, now.media]] as const).map(([l, n, max]) => <div key={l}><div className="row between" style={{ marginBottom: 7 }}><span>{t(l)}</span><strong className="num">{max === null ? `${num(n)}, ${t('illimité')}` : <span className="ltr">{num(n)} / {num(max)}</span>}</strong></div>{max !== null && <Meter gold value={n} max={max} />}</div>)}</div></div></section>
    {s.requested_plan && <Note tone="ambre"><div className="row between"><span className="grow">{t('Passage au plan {plan} demandé. Il s’active après confirmation de l’équipe.', { plan: PLANS[s.requested_plan].name })}</span><Btn look="sm" busy={busy} onClick={() => act({ action: 'undo' }, t('Demande retirée'))}>{t('Retirer la demande')}</Btn></div></Note>}
    <NoPayment />
    <section className="plans">{(Object.keys(PLANS) as PlanId[]).map((id) => { const p = PLANS[id], mine = id === s.plan; return <article key={id} className={`card plan ${mine ? 'now' : ''}`}><div className="row between"><h2><bdi>{p.name}</bdi></h2>{mine && <Badge tone="or">{t('Votre plan')}</Badge>}</div><p className="cost">{num(p.price)} <small>{t('MAD par mois')}</small></p><ul>{p.features.map((f) => <li key={f}><Check size={17} />{t(f)}</li>)}</ul>{!mine && <Btn look={p.price > now.price ? 'main' : ''} busy={busy} disabled={s.requested_plan === id} onClick={() => change(id)}>{s.requested_plan === id ? t('Demande envoyée') : p.price > now.price ? t('Passer au plan {plan}', { plan: p.name }) : t('Choisir {plan}', { plan: p.name })}</Btn>}</article>; })}</section>
    <Invoices list={data.invoices.slice(0, 3)} more={data.invoices.length > 3} />
    {s.status !== 'cancelled' && <div>{s.cancel_at_end ? <Btn busy={busy} onClick={() => act({ action: 'resume' }, t('Abonnement repris'))}>{t('Reprendre mon abonnement')}</Btn> : <Btn look="plain" busy={busy} onClick={cancel}>{t('Annuler mon abonnement')}</Btn>}</div>}
  </>;
}
function Invoices({ list, more }: { list: Invoice[]; more?: boolean }) {
  const get = async (i: Invoice) => { try { await openFile(`/invoices/${i.id}/pdf`); } catch { say(t('Le téléchargement n’est pas possible ici.'), true); } };
  return <section className="card flush"><header><h2>{t('Historique de facturation')}</h2>{more && <Btn look="plain sm" onClick={() => go('facturation')}>{t('Tout voir')}</Btn>}</header>{list.length ? <div className="scroll"><table className="cards"><thead><tr>{['Facture', 'Date', 'Plan', 'Montant', 'Statut', ''].map((h) => <th key={h}>{t(h)}</th>)}</tr></thead><tbody>{list.map((i) => <tr key={i.id}><td><strong className="ltr">{i.number}</strong> {i.is_demo && <Badge>{t('Démo')}</Badge>}</td><td className="right">{date(i.issued_on)}</td><td>{PLANS[i.plan].name}</td><td className="num right">{mad(i.amount)}</td><td><Status of={BILL} value={i.status} /></td><td style={{ textAlign: 'end' }}><Btn look="sm" icon={Download} onClick={() => get(i)}>PDF</Btn></td></tr>)}</tbody></table></div> : <Empty icon={ReceiptText} title={t('Aucune facture')} text={t('Vos factures arrivent ici après l’activation des paiements.')} />}</section>;
}
export function Billing() {
  const { me } = useSpace(), { data, error, reload } = useLoad<Data>('/subscription'), p = me.provider;
  if (!data) return <Wait error={error} retry={reload} />;
  return <><Head title={t('Facturation')} text={t('Vos factures et les informations qui y figurent.')} /><NoPayment /><Invoices list={data.invoices} /><section className="card"><header><h2>{t('Informations de facturation')}</h2><Btn look="sm" onClick={() => go('profil')}>{t('Modifier')}</Btn></header><dl className="facts">{([['Entreprise', p.name], ['Adresse', [p.address, p.city].filter(Boolean).join(', ')], ['Email', p.email]] as const).map(([k, v]) => <div key={k}><dt>{t(k)}</dt><dd>{v}</dd></div>)}</dl></section></>;
}
