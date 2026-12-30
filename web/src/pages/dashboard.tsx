import { ArrowRight, CheckCircle2, Circle, Clock3, Eye, Heart, ImagePlus, MessageSquareQuote, Package, Plus, Sparkles, ThumbsUp, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { PLANS, type Activity, type Inquiry } from '../../../core/schema.ts';
import { useLoad } from '../api';
import { LineChart } from '../charts';
import { ago, date, mad, num, pct, t } from '../i18n';
import { useSpace } from '../shell';
import { activityText } from '../texts';
import { ArchPhoto, ASK, Btn, Empty, go, Meter, Seg, Status, SUB, Wait, type View } from '../ui';

type Pair = { now: number; before: number };
interface Overview { kpis: { services: number; inquiries: number; inquiries30: Pair; waiting: number; accepted: number; views: Pair; favorites: Pair }; series: { days: string[]; views: number[]; favorites: number[]; inquiries: number[] }; recent: Inquiry[]; activity: Activity[]; completion: { percent: number; steps: { label: string; done: boolean; link: string }[] } }

/** Change against the period before. Nothing is shown when there is nothing to compare with. */
export const Change = ({ now, before, days = 30 }: Pair & { days?: number }) => { if (!before) return null; if (before < 20) return <small>{t('{n} sur les {days} jours précédents', { n: num(before), days })}</small>; const d = (now - before) / before; return <small><b className={d >= 0 ? 'up' : 'down'}>{d >= 0 ? '+' : ''}{pct(d)}</b> {t('par rapport aux {n} jours précédents', { n: days })}</small>; };
export const Kpi = ({ icon: I, value, label, pair, days, link }: { icon: LucideIcon; value: string; label: string; pair?: Pair; days?: number; link?: View }) => { const inside = <><span className="arch"><I size={19} /></span><span><strong>{value}</strong><span>{label}</span></span>{pair && <Change {...pair} days={days} />}</>; return link ? <button type="button" className="card kpi" onClick={() => go(link)}>{inside}</button> : <div className="card kpi">{inside}</div>; };

export function Dashboard() {
  const { me, preview } = useSpace(), { data, error, reload } = useLoad<Overview>('/overview'), [metric, setMetric] = useState<'views' | 'inquiries' | 'favorites'>('views');
  if (!data) return <Wait error={error} retry={reload} />;
  const { kpis: k, series, completion: c } = data, { provider, subscription: sub } = me, plan = PLANS[sub.plan];
  const metrics = [['views', t('Vues du profil')], ['inquiries', t('Demandes')], ['favorites', t('Favoris')]] as const;
  return <>
    <section className="hero">
      <div><h1>{t('Bonjour, {name}', { name: provider.name })} 👋</h1><p>{t('Voici un aperçu de votre activité sur MOUNASABATI.')}</p>
        <div className="row"><Btn look="gold" icon={Plus} onClick={() => go('services:nouveau')}>{t('Ajouter un service')}</Btn><Btn look="night" icon={Package} onClick={() => go('packs:nouveau')}>{t('Créer un pack')}</Btn><Btn look="night" icon={ImagePlus} onClick={() => go('galerie')}>{t('Ajouter des photos')}</Btn><Btn look="night" icon={Eye} onClick={preview}>{t('Aperçu public')}</Btn></div></div>
      {provider.cover_url && <ArchPhoto photo={provider.cover_url} />}
    </section>
    <section className="kpis" aria-label={t('Chiffres clés')}>
      <Kpi icon={Sparkles} value={num(k.services)} label={t('Services publiés')} link="services" />
      <Kpi icon={MessageSquareQuote} value={num(k.inquiries)} label={t('Demandes de devis reçues')} link="demandes" />
      <Kpi icon={Clock3} value={num(k.waiting)} label={t('Demandes en attente')} link="demandes" />
      <Kpi icon={ThumbsUp} value={num(k.accepted)} label={t('Demandes acceptées')} link="demandes" />
      <Kpi icon={Eye} value={num(k.views.now)} label={t('Vues du profil, 30 jours')} pair={k.views} />
      <Kpi icon={Heart} value={num(k.favorites.now)} label={t('Favoris clients, 30 jours')} pair={k.favorites} />
    </section>
    <div className="cols">
      <div>
        <section className="card"><header><h2>{t('Activité des 30 derniers jours')}</h2><Seg label={t('Donnée affichée')} value={metric} items={metrics} onPick={setMetric} /></header><LineChart label={metrics.find((m) => m[0] === metric)![1]} points={series.days.map((key, i) => ({ key, value: series[metric][i] }))} /></section>
        <section className="card"><header><h2>{t('Dernières demandes')}</h2><Btn look="plain sm" onClick={() => go('demandes')}>{t('Tout voir')}</Btn></header>
          {data.recent.length ? <ul className="list">{data.recent.map((i) => <li key={i.id}><button type="button" className="line" onClick={() => go(`demandes:${i.id}`)}><span className="grow"><strong><bdi>{i.customer_name}</bdi></strong><span className="small muted" style={{ display: 'block' }}>{t(i.event_type)}{i.event_date && `, ${date(i.event_date)}`}{i.budget !== null && `, ${mad(i.budget)}`}</span></span><span style={{ textAlign: 'end' }}><Status of={ASK} value={i.status} /><span className="small muted" style={{ display: 'block', marginTop: 3 }}>{ago(i.created_at)}</span></span></button></li>)}</ul> : <Empty icon={MessageSquareQuote} title={t('Pas encore de demande')} text={t('Les demandes de devis de vos clients arrivent ici.')} />}</section>
      </div>
      <div>
        <section className="card"><header><h2>{t('Profil complété')}</h2><strong style={{ font: '600 26px var(--titre)', color: 'var(--bordeaux)' }}>{pct(c.percent / 100)}</strong></header><Meter value={c.percent} max={100} /><ul className="steps" style={{ marginTop: 12 }}>{[...c.steps].sort((a, b) => Number(a.done) - Number(b.done)).slice(0, c.percent === 100 ? 3 : 5).map((s) => <li key={s.label}><button type="button" className={s.done ? 'done' : ''} onClick={() => go(s.link)}>{s.done ? <CheckCircle2 size={19} aria-label={t('Fait')} /> : <Circle size={19} aria-label={t('À faire')} />}<span className="grow">{t(s.label)}</span>{!s.done && <ArrowRight size={16} className="flip" />}</button></li>)}</ul></section>
        <section className="card plan-now"><header><h2>{t('Plan {plan}', { plan: plan.name })}</h2><Status of={SUB} value={sub.status} /></header><p className="muted">{sub.status === 'pending' ? t('L’équipe MOUNASABATI va activer votre espace. Vous pouvez déjà tout préparer.') : sub.renews_at ? t(sub.cancel_at_end ? 'Votre abonnement s’arrête le {date}.' : 'Prochain renouvellement le {date}.', { date: date(sub.renews_at) }) : ''}</p><p style={{ margin: '14px 0 7px', fontSize: 14 }}>{plan.services === null ? t('{n} services, sans limite', { n: me.counts.services }) : t('{n} services sur {max}', { n: me.counts.services, max: plan.services })}</p>{plan.services !== null && <Meter gold value={me.counts.services} max={plan.services} />}<Btn look="night" style={{ marginTop: 18, width: '100%' }} onClick={() => go('abonnement')}>{t('Gérer mon abonnement')}</Btn></section>
        <section className="card"><header><h2>{t('Activité récente')}</h2></header>{data.activity.length ? <ul className="list">{data.activity.map((a) => { const x = activityText(a); return <li key={a.id}><div className="t"><strong><bdi>{x.title}</bdi></strong><span className="small muted"><bdi>{x.text}</bdi></span></div><span className="small muted">{ago(a.created_at)}</span></li>; })}</ul> : <p className="muted">{t('Vos actions apparaîtront ici.')}</p>}</section>
      </div>
    </div>
  </>;
}
