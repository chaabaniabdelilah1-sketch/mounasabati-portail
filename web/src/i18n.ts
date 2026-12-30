import ar from './locales/ar.json';
import en from './locales/en.json';

export type Locale = 'fr' | 'ar' | 'en';
export const LANGUAGES: [Locale, string][] = [['fr', 'Français'], ['ar', 'العربية'], ['en', 'English']];
// French is the source: each French sentence is the key of its translation. To add a language, add a file and one line here.
const books: Record<Locale, Record<string, string>> = { fr: {}, ar, en };
const TAGS: Record<Locale, string> = { fr: 'fr-FR', ar: 'ar-MA', en: 'en-GB' };
let locale: Locale = 'fr';

export const getLocale = () => locale;
export function setLocale(l: Locale) {
  locale = books[l] ? l : 'fr';
  document.documentElement.lang = locale;
  document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
}
export const t = (text: string, values: Record<string, string | number> = {}) => (books[locale][text] ?? text).replace(/\{(\w+)\}/g, (m, k) => (k in values ? String(values[k]) : m));

const at = (v: string) => (v.length === 10 ? new Date(`${v}T12:00:00`) : new Date(v));
export const num = (n: number) => new Intl.NumberFormat(TAGS[locale]).format(n);
export const mad = (n: number) => (locale === 'ar' ? `${num(n)} درهم` : `${num(n)} MAD`);
export const pct = (n: number) => new Intl.NumberFormat(TAGS[locale], { style: 'percent', maximumFractionDigits: 1 }).format(n);
export const date = (v: string, o: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) => new Intl.DateTimeFormat(TAGS[locale], o).format(at(v));
export function ago(v: string) {
  const s = (at(v).getTime() - Date.now()) / 1000, f = new Intl.RelativeTimeFormat(TAGS[locale], { numeric: 'auto' });
  return -s < 3600 ? f.format(Math.min(-1, Math.round(s / 60)), 'minute') : -s < 86_400 ? f.format(Math.round(s / 3600), 'hour') : -s < 86_400 * 30 ? f.format(Math.round(s / 86_400), 'day') : date(v);
}
export const fileSize = (b: number) => (b > 1e6 ? `${num(Math.round(b / 1e5) / 10)} ${t('Mo')}` : `${num(Math.max(1, Math.round(b / 1000)))} ${t('Ko')}`);
