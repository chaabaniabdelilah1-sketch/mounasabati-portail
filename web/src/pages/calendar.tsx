import { CalendarCheck2, ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { DAYS, type Availability, type Inquiry } from '../../../core/schema.ts';
import { addDays, addMonth, dayOf } from '../../../core/util.ts';
import { api, useLoad } from '../api';
import { date, num, t } from '../i18n';
import { ASK, Btn, Empty, go, Head, IconBtn, Input, say, Status, useAct, Wait } from '../ui';

interface Data { items: Availability[]; events: { id: string; day: string; name: string; event_type: string; status: Inquiry['status'] }[] }
export function Calendar() {
  const today = dayOf(new Date()), { data, error, reload, set } = useLoad<Data>('/availability'), [month, setMonth] = useState(`${today.slice(0, 7)}-01`), [days, setDays] = useState<string[]>([]), [note, setNote] = useState(''), { busy, run } = useAct();
  if (!data) return <Wait error={error} retry={reload} />;
  const lead = (new Date(`${month}T12:00:00Z`).getUTCDay() + 6) % 7, length = Number(addDays(addMonth(month), -1).slice(8)), cells = Array.from({ length }, (_, i) => addDays(month, i));
  const info = (d: string) => data.items.find((a) => a.day === d), asked = (d: string) => data.events.filter((e) => e.day === d);
  const save = (status: 'free' | 'blocked' | 'booked') => run(async () => { const r = await api('PUT', '/availability', { days, status, note }); set({ ...data, items: r.items }); setDays([]); setNote(''); say(t('Agenda mis à jour')); });
  const next = data.events.filter((e) => e.day >= today).sort((a, b) => a.day.localeCompare(b.day)).slice(0, 7);
  return <>
    <Head title={t('Disponibilités')} text={t('Touchez un ou plusieurs jours, puis choisissez leur état. Un devis accepté réserve sa date.')} />
    <div className="cols"><div>
      <section className="card"><header><h2 style={{ textTransform: 'capitalize' }}>{date(month, { month: 'long', year: 'numeric' })}</h2><div className="row"><Btn look="sm" onClick={() => setMonth(`${today.slice(0, 7)}-01`)}>{t('Aujourd’hui')}</Btn><IconBtn className="flip" icon={ChevronLeft} label={t('Mois précédent')} disabled={month <= today.slice(0, 8)} onClick={() => setMonth(addMonth(month, -1))} /><IconBtn className="flip" icon={ChevronRight} label={t('Mois suivant')} onClick={() => setMonth(addMonth(month))} /></div></header>
        <div className="cal">{DAYS.map((d) => <span key={d} title={t(d)}>{date(`2024-01-0${DAYS.indexOf(d) + 1}`, { weekday: 'short' })}</span>)}{Array.from({ length: lead }, (_, i) => <span key={`v${i}`} />)}{cells.map((d) => { const a = info(d), e = asked(d), label = a ? t(a.status === 'blocked' ? 'Indisponible' : 'Réservé') : e.length ? t('Demande') : ''; return <button key={d} type="button" className={`day ${a?.status ?? (e.length ? 'ask' : '')} ${d === today ? 'today' : ''}`} disabled={d < today} aria-pressed={days.includes(d)} aria-label={[date(d, { weekday: 'long', day: 'numeric', month: 'long' }), label, a?.note].filter(Boolean).join(', ')} title={a?.note || e.map((x) => x.name).join(', ')} onClick={() => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d])}>{num(Number(d.slice(8)))}<small className="cut">{label}</small></button>; })}</div>
        <div className="row" style={{ marginTop: 18, gap: 18 }}>{([['', 'Libre'], ['ask', 'Demande en cours'], ['booked', 'Réservé'], ['blocked', 'Indisponible']] as const).map(([c, l]) => <span key={l} className="key"><i className={c ? `day ${c}` : ''} style={{ aspectRatio: 1, padding: 0 }} />{t(l)}</span>)}</div></section>
    </div><div>
      <section className="card form"><h2>{days.length ? t('{n} jours choisis', { n: num(days.length) }) : t('Changer un jour')}</h2>{days.length ? <><p className="muted small">{[...days].sort().map((d) => date(d, { day: 'numeric', month: 'short' })).join(', ')}</p><Input label={t('Note privée (facultatif)')} value={note} maxLength={200} onText={setNote} /><div className="stack" style={{ gap: 10 }}><Btn look="main" busy={busy} onClick={() => save('booked')}>{t('Marquer réservé')}</Btn><Btn busy={busy} onClick={() => save('blocked')}>{t('Marquer indisponible')}</Btn><Btn busy={busy} onClick={() => save('free')}>{t('Rendre libre')}</Btn><Btn look="plain" onClick={() => setDays([])}>{t('Annuler')}</Btn></div></> : <p className="muted">{t('Choisissez des jours dans le calendrier pour les bloquer ou les réserver.')}</p>}</section>
      <section className="card"><header><h2>{t('Prochains événements')}</h2></header>{next.length ? <ul className="list">{next.map((e) => <li key={e.id}><button type="button" className="line" onClick={() => go(`demandes:${e.id}`)}><span className="grow"><strong>{t(e.event_type)} : {e.name}</strong><span className="small muted">{date(e.day)}</span></span><Status of={ASK} value={e.status} /></button></li>)}</ul> : <Empty icon={CalendarCheck2} title={t('Rien de prévu')} text={t('Les dates de vos demandes s’affichent ici.')} />}</section>
    </div></div>
  </>;
}
