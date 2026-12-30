import { useEffect, useRef, useState } from 'react';
import { date, num, t } from './i18n';

function useWidth() {
  const ref = useRef<HTMLDivElement>(null), [w, set] = useState(0);
  useEffect(() => { const o = new ResizeObserver(([e]) => set(Math.round(e.contentRect.width))); o.observe(ref.current!); return () => o.disconnect(); }, []);
  return [ref, w] as const;
}
/** Round axis values: 0, half, top. */
const topOf = (max: number) => { const p = 10 ** Math.floor(Math.log10(Math.max(4, max))); return [1, 2, 4, 5, 6, 8, 10].map((m) => m * p).find((v) => v >= max && v % 2 === 0) ?? 10 * p; };
const H = 230, B = 26, T = 14;

interface Props { points: { key: string; value: number }[]; label: string; month?: boolean }
const name = (key: string, long: boolean, month?: boolean) => month ? date(`${key}-01`, long ? { month: 'long', year: 'numeric' } : { month: 'short' }) : date(key, long ? { weekday: 'long', day: 'numeric', month: 'long' } : { day: 'numeric', month: 'short' });

function Frame({ points, label, month, kind }: Props & { kind: 'line' | 'bar' }) {
  const [ref, w] = useWidth(), [on, setOn] = useState<number | null>(null);
  const top = topOf(Math.max(...points.map((p) => p.value))), left = num(top).length * 8 + 12, inner = Math.max(1, w - left - 8), step = inner / (kind === 'line' ? points.length - 1 : points.length);
  const x = (i: number) => left + (kind === 'line' ? i * step : (i + 0.5) * step), y = (v: number) => T + (H - T - B) * (1 - v / top);
  const every = Math.ceil(points.length / Math.max(2, Math.floor(inner / 74))), bar = Math.min(24, step * 0.62), path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join('');
  const move = (clientX: number) => { const r = ref.current!.getBoundingClientRect(), i = kind === 'line' ? Math.round((clientX - r.left - left) / step) : Math.floor((clientX - r.left - left) / step); setOn(Math.max(0, Math.min(points.length - 1, i))); };
  const total = points.reduce((n, p) => n + p.value, 0);
  return <div>
    <div className="chart" ref={ref} tabIndex={0} role="img" aria-label={`${label} : ${num(total)}`} onPointerMove={(e) => move(e.clientX)} onPointerDown={(e) => move(e.clientX)} onPointerLeave={() => setOn(null)} onBlur={() => setOn(null)} onKeyDown={(e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); setOn(Math.max(0, Math.min(points.length - 1, (on ?? points.length - 1 - d) + d))); } }}>
      <svg height={H} viewBox={`0 0 ${Math.max(1, w)} ${H}`}>
        {w > 0 && <>
          {[0, top / 2, top].map((v) => <g key={v}><line x1={left} x2={w - 8} y1={y(v)} y2={y(v)} stroke="#E5D9C9" /><text x={left - 8} y={y(v) + 4} textAnchor="end">{num(v)}</text></g>)}
          {points.map((p, i) => (points.length - 1 - i) % every === 0 && <text key={p.key} x={i === points.length - 1 ? w - 2 : x(i)} y={H - 6} textAnchor={i === points.length - 1 ? 'end' : 'middle'}>{name(p.key, false, month)}</text>)}
          {kind === 'line' ? <><path d={`${path}L${x(points.length - 1)},${y(0)}L${x(0)},${y(0)}Z`} fill="#7A0F3C" opacity=".1" /><path d={path} fill="none" stroke="#7A0F3C" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />{on !== null && <line x1={x(on)} x2={x(on)} y1={T} y2={y(0)} stroke="#6B5260" />}<circle cx={x(on ?? points.length - 1)} cy={y(points[on ?? points.length - 1].value)} r="5" fill="#7A0F3C" stroke="#fff" strokeWidth="2" /></>
            : points.map((p, i) => { const h = y(0) - y(p.value), r = Math.min(4, h); return p.value > 0 && <path key={p.key} className={on === i ? 'on' : ''} fill="#7A0F3C" d={`M${x(i) - bar / 2},${y(0)}v${-(h - r)}q0,${-r} ${r},${-r}h${bar - 2 * r}q${r},0 ${r},${r}v${h - r}z`} />; })}
        </>}
      </svg>
      {on !== null && <div className="tip" style={{ left: Math.max(76, Math.min(w - 76, x(on))), top: Math.max(52, y(points[on].value) - 12) }}><b>{num(points[on].value)}</b>{name(points[on].key, true, month)}</div>}
    </div>
    <details className="data"><summary>{t('Voir les chiffres')}</summary><div className="scroll" style={{ maxHeight: 260 }}><table><thead><tr><th>{month ? t('Mois') : t('Jour')}</th><th>{label}</th></tr></thead><tbody>{[...points].reverse().map((p) => <tr key={p.key}><td>{name(p.key, true, month)}</td><td className="num">{num(p.value)}</td></tr>)}</tbody></table></div></details>
  </div>;
}
export const LineChart = (p: Props) => <Frame {...p} kind="line" />;
export const BarChart = (p: Props) => <Frame {...p} kind="bar" />;
export function Bars({ rows }: { rows: { label: string; value: number }[] }) {
  const max = Math.max(...rows.map((r) => r.value)), total = rows.reduce((n, r) => n + r.value, 0);
  return <ul className="bars">{rows.map((r) => <li key={r.label} title={`${Math.round((r.value / total) * 100)} %`}><div className="row between" style={{ flexWrap: 'nowrap' }}><span className="cut">{r.label}</span><strong className="num">{num(r.value)}</strong></div><div className="track"><i style={{ width: `${(r.value / max) * 100}%` }} /></div></li>)}</ul>;
}
