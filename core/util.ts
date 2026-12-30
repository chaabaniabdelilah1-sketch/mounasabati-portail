import type { Media, Pack, Provider, Service, Subscription } from './schema.ts';

/** Local day in Morocco, as YYYY-MM-DD. */
export const dayOf = (d: Date | string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(d));
export const addDays = (day: string, n: number) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const addMonth = (day: string, n = 1) => {
  const [y, m, d] = day.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last), 12)).toISOString().slice(0, 10);
};

export const slugify = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
export const packPrice = (p: Pick<Pack, 'price' | 'discount'>) => (p.price === null ? null : Math.round(p.price * (1 - p.discount / 100)));

/** Moroccan numbers become international (212…), as WhatsApp links need. */
export const waNumber = (phone: string) => { const n = phone.replace(/[^\d+]/g, ''); return n.startsWith('+') ? n.slice(1) : n.startsWith('00') ? n.slice(2) : n.startsWith('0') ? `212${n.slice(1)}` : n; };
export const waLink = (phone: string, text = '') => `https://wa.me/${waNumber(phone)}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
export const socialLink = (site: 'instagram' | 'facebook', v: string) => { const h = v.trim().replace(/^https?:\/\/(www\.|m\.)?(instagram|facebook)\.com\//i, '').replace(/^@/, '').replace(/\/+$/, ''); return h ? `https://www.${site}.com/${encodeURI(h)}` : ''; };

/** What a provider still has to fill in. Shared by the API and the interface. */
export function completion(p: Provider, services: Pick<Service, 'id'>[] | number, media: Pick<Media, 'id'>[] | number) {
  const n = (v: { length: number } | number) => (typeof v === 'number' ? v : v.length);
  const steps = [
    { label: 'Ajouter votre logo', done: !!p.logo_url, link: 'profil' },
    { label: 'Ajouter une photo de couverture', done: !!p.cover_url, link: 'profil' },
    { label: 'Décrire votre entreprise', done: p.description.length >= 60, link: 'profil' },
    { label: 'Indiquer votre ville et votre adresse', done: !!p.city && !!p.address, link: 'profil' },
    { label: 'Ajouter téléphone et WhatsApp', done: !!p.phone && !!p.whatsapp, link: 'profil' },
    { label: 'Renseigner vos horaires', done: p.hours.some((h) => h.open), link: 'profil' },
    { label: 'Publier un premier service', done: n(services) > 0, link: 'services' },
    { label: 'Ajouter 5 photos de vos réalisations', done: n(media) >= 5, link: 'galerie' },
    { label: 'Faire vérifier votre entreprise', done: p.verification === 'verified', link: 'verification' },
  ];
  return { steps, percent: Math.round((steps.filter((s) => s.done).length / steps.length) * 100) };
}

/** A profile is public while its subscription runs. */
export const isLive = (s: Subscription | null, today: string) => !!s && (s.status === 'active' || s.status === 'trial') && !((s.status === 'trial' || s.cancel_at_end) && !!s.renews_at && s.renews_at < today);
