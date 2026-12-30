import { Eye, Heart, MessageSquareQuote, Percent, Sparkles, TrendingUp } from 'lucide-react';
import { useState } from 'react';
import { PLANS } from '../../../core/schema.ts';
import { useLoad } from '../api';
import { BarChart, Bars } from '../charts';
import { num, pct, t } from '../i18n';
import { useSpace } from '../shell';
import { Btn, Empty, go, Head, Seg, Wait } from '../ui';
import { Kpi } from './dashboard';

type Period = { views: number; service_views: number; favorites: number; inquiries: number; conversion: number | null };
interface Stats { range: number; now: Period; before: Period; months: { month: string; views: number; inquiries: number }[]; services: { id: string; title: string; count: number }[]; cities: { city: string; count: number }[] }
export function Statistics() {
  const { me } = useSpace(), title = <Head title={t('Statistiques')} text={t('Ce que les visiteurs regardent, et ce qui vous amène des demandes.')} />;
  return PLANS[me.subscription.plan].stats ? <Numbers /> : <>{title}<div className="card"><Empty icon={TrendingUp} title={t('Statistiques à partir du plan Pro')} text={t('Suivez vos vues, vos favoris, vos services les plus consultés et les villes de vos visiteurs.')}><Btn look="main" onClick={() => go('abonnement')}>{t('Voir les plans')}</Btn></Empty></div></>;
}
function Numbers() {
  const [range, setRange] = useState<'30' | '90' | '365'>('30'), [by, setBy] = useState<'views' | 'inquiries'>('views'), { data, error, reload } = useLoad<Stats>(`/stats?range=${range}`);
  if (!data) return <Wait error={error} retry={reload} />;
  const { now, before } = data, days = data.range, nothing = t('Pas encore de visite sur cette période.');
  const kpis = [[Eye, 'Vues du profil', 'views'], [Sparkles, 'Vues des services', 'service_views'], [Heart, 'Favoris clients', 'favorites'], [MessageSquareQuote, 'Demandes de devis', 'inquiries']] as const;
  return <>
    <Head title={t('Statistiques')} text={t('Ce que les visiteurs regardent, et ce qui vous amène des demandes.')}><Seg label={t('Période')} value={range} onPick={setRange} items={[['30', t('30 jours')], ['90', t('3 mois')], ['365', t('12 mois')]]} /></Head>
    <section className="kpis five">{kpis.map(([I, label, k]) => <Kpi key={k} icon={I} label={t(label)} value={num(now[k])} pair={{ now: now[k], before: before[k] }} days={days} />)}<Kpi icon={Percent} label={t('Vues qui deviennent une demande')} value={now.conversion === null ? '0 %' : pct(now.conversion)} /></section>
    <section className="card"><header><h2>{t('Mois par mois')}</h2><Seg label={t('Donnée affichée')} value={by} onPick={setBy} items={[['views', t('Vues du profil')], ['inquiries', t('Demandes')]]} /></header><BarChart month label={by === 'views' ? t('Vues du profil') : t('Demandes')} points={data.months.map((m) => ({ key: m.month, value: m[by] }))} /></section>
    <div className="two" style={{ gap: 20 }}><section className="card"><header><h2>{t('Services les plus vus')}</h2></header>{data.services.length ? <Bars rows={data.services.map((s) => ({ label: s.title, value: s.count }))} /> : <p className="muted">{nothing}</p>}</section>
      <section className="card"><header><h2>{t('D’où viennent vos visiteurs')}</h2></header>{data.cities.length ? <Bars rows={data.cities.map((c) => ({ label: c.city ? t(c.city) : t('Ville inconnue'), value: c.count }))} /> : <p className="muted">{nothing}</p>}</section></div>
  </>;
}
