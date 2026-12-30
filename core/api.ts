import { z } from 'zod';
import { CATEGORIES, DAYS, DOCUMENT_KINDS, INQUIRY_STATUS, LOCALES, PLANS, PRICE_TYPES, PROMO_CODE, STAT_KINDS, VERIFICATION, type Inquiry, type Pack, type PlanId, type Provider, type Repo, type Scope, type Service, type Subscription, type User } from './schema.ts';
import { addDays, addMonth, completion, dayOf, isLive, slugify } from './util.ts';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public fields: Record<string, string> = {}) { super(message); }
}
/** What the host (server or demo) must provide. */
export interface Ctx {
  repo(scope: Scope): Repo;
  now(): Date;
  hash(password: string): Promise<string>;
  verify(password: string, hash: string): Promise<boolean>;
  token(): string;
  digest(token: string): Promise<string>;
  /** Sends an email. Returns false when no mail service is configured. */
  mail(to: string, subject: string, text: string): Promise<boolean>;
  /** True when the file was uploaded by this provider. */
  ownsFile(ref: string, providerId: string): boolean;
  removeFile(ref: string): Promise<void>;
  appUrl: string;
  /** Address of the MOUNASABATI store, empty when it is not linked. */
  storeUrl: string;
}
export interface Req { method: string; path: string; query?: Record<string, string>; body?: unknown; sid?: string | null; city?: string }
export interface Res { status: number; data: any; session?: string | null }

// ---------- validation ----------
const REQUIRED = 'Ce champ est obligatoire.';
const text = (max = 200) => z.string().trim().max(max, 'Ce texte est trop long.');
const need = (max = 200) => text(max).min(1, REQUIRED);
const email = text(200).toLowerCase().regex(/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, 'Écrivez une adresse valide, comme nom@exemple.com.');
const phone = text(30).refine((v) => { const n = v.replace(/[\s().-]/g, ''); return /^(\+212|00212|0)[5-8]\d{8}$/.test(n) || /^(\+|00)(?!212)\d{8,15}$/.test(n); }, 'Écrivez un numéro valide, comme 06 12 34 56 78.');
const optional = <T extends z.ZodType>(s: T) => z.union([z.literal(''), s]);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choisissez une date.');
const amount = z.number({ error: 'Écrivez un montant.' }).int('Écrivez un montant sans virgule.').min(0, 'Le montant ne peut pas être négatif.').max(10_000_000, 'Ce montant est trop élevé.');
const password = z.string().min(8, 'Le mot de passe doit avoir au moins 8 caractères.').max(200);
const site = optional(text(300).transform((v) => (/^https?:\/\//i.test(v) ? v : `https://${v}`)).refine((v) => { try { return new URL(v).hostname.includes('.'); } catch { return false; } }, 'Écrivez une adresse de site valide.'));
const plan = z.enum(['starter', 'pro', 'premium']);
const file = text(3_000_000);

const profileShape = z.object({
  name: need(120), logo_url: file, cover_url: file, category: z.enum(CATEGORIES, { error: 'Choisissez une catégorie.' }), categories: z.array(z.enum(CATEGORIES)).max(5, 'Choisissez 5 catégories au maximum.'),
  description: text(3000), city: need(80), address: text(300), phone, whatsapp: optional(phone), email, website: site, instagram: text(200), facebook: text(200),
  hours: z.array(z.object({ open: z.boolean(), from: z.string().regex(/^\d{2}:\d{2}$/), to: z.string().regex(/^\d{2}:\d{2}$/) })).length(DAYS.length),
}).partial();
const serviceShape = z.object({
  title: need(120), category: z.enum(CATEGORIES, { error: 'Choisissez une catégorie.' }), description: text(4000).default(''), cover_url: file.default(''), gallery: z.array(file).max(12, 'Un service peut avoir 12 photos au maximum.').default([]),
  price: amount.nullable().default(null), price_type: z.enum(PRICE_TYPES).default('from'), location: text(200).default(''), availability: text(300).default(''),
  options: z.array(z.object({ name: need(120), price: amount.nullable() })).max(20).default([]), submit: z.boolean().default(false),
}).refine((s) => s.price_type === 'quote' || s.price !== null, { path: ['price'], message: 'Écrivez un prix, ou choisissez « Sur devis ».' })
  .refine((s) => !s.submit || !!s.cover_url, { path: ['cover_url'], message: 'Ajoutez une photo de couverture avant l’envoi.' })
  .refine((s) => !s.submit || s.description.length >= 30, { path: ['description'], message: 'Écrivez au moins 30 caractères avant l’envoi.' });
const packShape = z.object({
  name: need(120), cover_url: file.default(''), description: text(4000).default(''), service_ids: z.array(z.string()).max(30).default([]), extras: z.array(need(160)).max(30).default([]),
  price: amount.nullable().default(null), discount: z.number().int().min(0, 'La remise va de 0 à 90 %.').max(90, 'La remise va de 0 à 90 %.').default(0), valid_from: day.nullable().default(null), valid_to: day.nullable().default(null),
  conditions: text(2000).default(''), submit: z.boolean().default(false),
}).refine((p) => p.price !== null, { path: ['price'], message: 'Écrivez le prix du pack.' })
  .refine((p) => !p.valid_from || !p.valid_to || p.valid_from <= p.valid_to, { path: ['valid_to'], message: 'La fin doit venir après le début.' })
  .refine((p) => p.service_ids.length + p.extras.length > 0, { path: ['service_ids'], message: 'Ajoutez au moins un service au pack.' })
  .refine((p) => !p.submit || !!p.cover_url, { path: ['cover_url'], message: 'Ajoutez une photo de couverture avant l’envoi.' });
const clientShape = z.object({ name: need(120), email: optional(email).default(''), phone: optional(phone).default(''), city: text(80).default(''), notes: text(2000).default('') });
const inquiryShape = z.object({
  customer_name: need(120), customer_email: email, customer_phone: optional(phone).default(''), event_type: need(80), event_date: day.nullable().default(null), event_city: text(80).default(''),
  guests: z.number().int().min(1).max(100_000).nullable().default(null), service_id: z.string().nullable().default(null), budget: amount.nullable().default(null), message: need(3000),
  /** Hidden field: people leave it empty, robots fill it in. */
  site_web: z.string().max(200).default(''),
});

function parse<T extends z.ZodType>(shape: T, body: unknown): z.output<T> {
  const r = shape.safeParse(body ?? {});
  if (r.success) return r.data;
  const fields: Record<string, string> = {};
  for (const i of r.error.issues) fields[i.path.join('.')] ??= i.code === 'invalid_type' && i.input === undefined ? REQUIRED : i.message;
  throw new ApiError(422, 'invalid', 'Vérifiez les champs signalés.', fields);
}

// ---------- routes ----------
interface Call { ctx: Ctx; db: Repo; p: Record<string, string>; q: Record<string, string>; body: any; user: User; pid: string; today: string; stamp: string; city: string; sid: string | null; sign(user: User): Promise<string> }
type Handler = (c: Call) => Promise<any>;
type Access = 'public' | 'provider' | 'admin';
const routes: { method: string; parts: string[]; access: Access; run: Handler }[] = [];
const on = (access: Access, spec: string, run: Handler) => { const [method, path] = spec.split(' '); routes.push({ method, parts: path.split('/').filter(Boolean), access, run }); };
const missing = () => new ApiError(404, 'not_found', 'Élément introuvable.');
const or404 = <T>(v: T | null): T => { if (v === null) throw missing(); return v; };

const publicUser = (u: User) => ({ id: u.id, email: u.email, name: u.name, role: u.role, locale: u.locale, provider_id: u.provider_id });
const log = (c: Call, kind: string, params: Record<string, string> = {}) => c.db.insert('activity', { provider_id: c.pid, kind, params, created_at: c.stamp });
const notify = (c: Pick<Call, 'db' | 'stamp'>, provider_id: string, kind: string, params: Record<string, string>, link: string) => c.db.insert('notifications', { provider_id, kind, params, link, created_at: c.stamp });
const subOf = async (db: Repo, provider_id: string) => or404(await db.find('subscriptions', { provider_id }));

async function checkFiles(c: Call, ...refs: string[]) {
  if (refs.some((r) => r && !c.ctx.ownsFile(r, c.pid))) throw new ApiError(422, 'file', 'Ce fichier ne vient pas de votre espace. Envoyez-le de nouveau.');
}
/** Emails the provider when the preference is on. */
async function alertProvider(c: Pick<Call, 'ctx'>, p: Provider, pref: string, subject: string, body: string) {
  if (p.email && p.prefs[pref] !== false) await c.ctx.mail(p.email, subject, body);
}
/** The date of an accepted request becomes a booked day in the calendar, unless the provider already marked it. */
async function book(db: Repo, i: Inquiry) {
  if (i.event_date && !(await db.find('availability', { provider_id: i.provider_id, day: i.event_date }))) await db.insert('availability', { provider_id: i.provider_id, day: i.event_date, status: 'booked', note: `${i.event_type} : ${i.customer_name}` });
}

// --- accounts ---
on('public', 'POST /auth/signup', async (c) => {
  const b = parse(z.object({ business: need(120), name: need(120), email, password, phone, category: z.enum(CATEGORIES, { error: 'Choisissez une catégorie.' }), city: need(80), plan: plan.default('starter'), promo: text(40).default(''), locale: z.enum(LOCALES).default('fr'), terms: z.literal(true, { error: 'Acceptez les conditions pour continuer.' }) }), c.body);
  const promo = b.promo.toUpperCase();
  if (promo && promo !== PROMO_CODE) throw new ApiError(422, 'invalid', 'Vérifiez les champs signalés.', { promo: 'Ce code n’existe pas.' });
  if (await c.db.find('users', { email: b.email })) throw new ApiError(422, 'invalid', 'Vérifiez les champs signalés.', { email: 'Un compte existe déjà avec cette adresse.' });
  let slug = slugify(b.business) || 'prestataire';
  if (await c.db.find('providers', { slug })) slug += `-${c.ctx.token().replace(/[^a-z0-9]/gi, '').slice(0, 5).toLowerCase()}`;
  const provider = await c.db.insert('providers', { slug, name: b.business, category: b.category, city: b.city, phone: b.phone, email: b.email, hours: DAYS.map((_, i) => ({ open: i < 6, from: '09:00', to: '18:00' })), created_at: c.stamp });
  const user = await c.db.insert('users', { email: b.email, password_hash: await c.ctx.hash(b.password), name: b.name, role: 'provider', provider_id: provider.id, locale: b.locale, created_at: c.stamp });
  await c.db.insert('subscriptions', { provider_id: provider.id, plan: b.plan, status: 'pending', promo_code: promo, created_at: c.stamp });
  await c.db.insert('albums', { provider_id: provider.id, name: 'Réalisations', position: 0 });
  await notify(c, provider.id, 'welcome', { name: b.business }, 'profil');
  return { user: publicUser(user), session: await c.sign(user) };
});
on('public', 'POST /auth/login', async (c) => {
  const b = parse(z.object({ email, password: z.string().min(1, REQUIRED).max(200) }), c.body);
  const user = await c.db.find('users', { email: b.email });
  // The hash is checked even for an unknown address, so the answer takes the same time.
  const ok = await c.ctx.verify(b.password, user?.password_hash ?? '');
  if (!user || !ok) throw new ApiError(401, 'login', 'Adresse ou mot de passe incorrect.');
  return { user: publicUser(user), session: await c.sign(user) };
});
on('public', 'POST /auth/logout', async (c) => {
  if (c.sid) await c.db.remove('sessions', await c.ctx.digest(c.sid));
  return { session: null };
});
on('public', 'POST /auth/forgot', async (c) => {
  const b = parse(z.object({ email }), c.body);
  const user = await c.db.find('users', { email: b.email });
  if (user) {
    const token = c.ctx.token();
    await c.db.update('users', user.id, { reset_hash: await c.ctx.digest(token), reset_expires: new Date(c.ctx.now().getTime() + 3600_000).toISOString() });
    await c.ctx.mail(user.email, 'MOUNASABATI : nouveau mot de passe', `Bonjour ${user.name},\n\nChoisissez un nouveau mot de passe ici (lien valable 1 heure) :\n${c.ctx.appUrl}/nouveau-mot-de-passe/${token}\n\nSi vous n’avez rien demandé, ignorez ce message.`);
  }
  return {};
});
on('public', 'POST /auth/reset', async (c) => {
  const b = parse(z.object({ token: need(200), password }), c.body);
  const user = await c.db.find('users', { reset_hash: await c.ctx.digest(b.token) });
  if (!user || !user.reset_expires || user.reset_expires < c.stamp) throw new ApiError(422, 'expired', 'Ce lien n’est plus valable. Demandez-en un nouveau.');
  await c.db.update('users', user.id, { password_hash: await c.ctx.hash(b.password), reset_hash: '', reset_expires: null });
  for (const s of await c.db.list('sessions', { user_id: user.id })) await c.db.remove('sessions', s.id);
  return {};
});

// --- public pages: profile, statistics, quote requests ---
async function publicProvider(c: Call) {
  const provider = await c.db.find('providers', { slug: c.p.slug });
  if (!provider || provider.status !== 'active' || !isLive(await c.db.find('subscriptions', { provider_id: provider.id }), c.today)) throw missing();
  return provider;
}
async function profileView(db: Repo, p: Provider) {
  const [services, packages, media, sub] = await Promise.all([db.list('services', { provider_id: p.id, status: 'published', active: true }, { order: 'created_at' }), db.list('packages', { provider_id: p.id, status: 'published', active: true }, { order: 'created_at' }), db.list('media', { provider_id: p.id }, { order: 'position' }), db.find('subscriptions', { provider_id: p.id })]);
  const { email: _e, prefs: _p, verification_note: _n, status: _s, email_verified: _ev, phone_verified: _pv, ...open } = p;
  return { provider: { ...open, verified: p.verification === 'verified', premium: !!sub && PLANS[sub.plan].badge && sub.status !== 'pending' }, services, packages, media };
}
/** The live providers, for the MOUNASABATI store: Premium first, then Pro. Fictional demo businesses are left out. */
on('public', 'GET /public/providers', async (c) => {
  const rank = { premium: 0, pro: 1, starter: 2 }, link = (u: string) => (u.startsWith('/') ? c.ctx.appUrl + u : u), limit = Math.min(Math.max(Number(c.q.limit) || 24, 1), 100), max = Number(c.q.max) || 0;
  const [providers, subs, services] = await Promise.all([c.db.list('providers', { status: 'active' }), c.db.list('subscriptions', {}), c.db.list('services', { status: 'published', active: true })]);
  const plan = new Map(subs.filter((s) => isLive(s, c.today)).map((s) => [s.provider_id, s.plan]));
  const items = providers.filter((p) => plan.has(p.id) && !p.is_demo && (!c.q.category || [p.category, ...p.categories].some((x) => slugify(x) === c.q.category)) && (!c.q.city || slugify(p.city) === c.q.city) && (c.q.featured !== '1' || plan.get(p.id) === 'premium')).map((p) => {
    const own = services.filter((s) => s.provider_id === p.id), prices = own.filter((s) => s.price_type !== 'quote' && s.price !== null).map((s) => s.price!);
    return { slug: p.slug, url: `${c.ctx.appUrl}/p/${p.slug}`, name: p.name, category: p.category, categories: p.categories, city: p.city, text: p.description.slice(0, 200), logo_url: link(p.logo_url), cover_url: link(p.cover_url || own.find((s) => s.cover_url)?.cover_url || ''), price_from: prices.length ? Math.min(...prices) : null, services: own.map((s) => s.title), verified: p.verification === 'verified', premium: plan.get(p.id) === 'premium', order: rank[plan.get(p.id)!], since: p.created_at };
  }).filter((p) => !max || (p.price_from !== null && p.price_from <= max)).sort((x, y) => x.order - y.order || (x.since < y.since ? 1 : -1));
  return { total: items.length, items: items.slice(0, limit).map(({ order: _o, since: _s, ...open }) => open) };
});
on('public', 'GET /public/providers/:slug', async (c) => ({ ...(await profileView(c.db, await publicProvider(c))), store: c.ctx.storeUrl }));
on('public', 'POST /public/providers/:slug/events', async (c) => {
  const b = parse(z.object({ kind: z.enum(STAT_KINDS), service_id: z.string().nullable().default(null), city: text(80).default('') }), c.body);
  const p = await publicProvider(c);
  if (b.service_id && !(await c.db.find('services', { id: b.service_id, provider_id: p.id }))) throw missing();
  await c.db.bump({ provider_id: p.id, day: c.today, kind: b.kind, service_id: b.service_id, city: b.city || c.city, count: 1 });
  return {};
});
on('public', 'POST /public/providers/:slug/inquiries', async (c) => {
  const { site_web, ...b } = parse(inquiryShape, c.body);
  if (site_web) return {};
  if (b.event_date && b.event_date < c.today) throw new ApiError(422, 'invalid', 'Vérifiez les champs signalés.', { event_date: 'Choisissez une date à venir.' });
  const p = await publicProvider(c);
  const service = b.service_id ? await c.db.find('services', { id: b.service_id, provider_id: p.id, status: 'published' }) : null;
  const client = (await c.db.find('clients', { provider_id: p.id, email: b.customer_email })) ?? (await c.db.insert('clients', { provider_id: p.id, name: b.customer_name, email: b.customer_email, phone: b.customer_phone, city: b.event_city, created_at: c.stamp }));
  const inquiry = await c.db.insert('inquiries', { ...b, provider_id: p.id, client_id: client.id, token: `${c.ctx.token()}~${p.id}`, service_id: service?.id ?? null, service_title: service?.title ?? '', status: 'new', created_at: c.stamp, updated_at: c.stamp });
  await notify(c, p.id, 'inquiry', { name: b.customer_name, event: b.event_type }, `demandes:${inquiry.id}`);
  await c.db.insert('activity', { provider_id: p.id, kind: 'inquiry', params: { name: b.customer_name }, created_at: c.stamp });
  await alertProvider(c, p, 'email_inquiry', 'MOUNASABATI : nouvelle demande de devis', `${b.customer_name} vous demande un devis (${b.event_type}).\n\n${b.message}\n\nRépondre : ${c.ctx.appUrl}/#demandes`);
  return { token: inquiry.token };
});
/** The client's private link ends with the provider's id, so that only this provider's requests are searched. */
async function byToken(c: Call) {
  const owner = /^[\w-]+~([\w-]{1,64})$/.exec(c.p.token)?.[1];
  return or404(owner ? await c.db.find('inquiries', { provider_id: owner, token: c.p.token }) : null);
}
on('public', 'GET /public/inquiries/:token', async (c) => {
  const i = await byToken(c);
  const p = or404(await c.db.find('providers', { id: i.provider_id }));
  const messages = await c.db.list('messages', { provider_id: p.id, inquiry_id: i.id }, { order: 'created_at' });
  return { store: c.ctx.storeUrl, provider: { name: p.name, logo_url: p.logo_url, slug: p.slug }, inquiry: { customer_name: i.customer_name, event_type: i.event_type, event_date: i.event_date, event_city: i.event_city, service_title: i.service_title, message: i.message, status: i.status, quote_amount: i.quote_amount, quote_text: i.quote_text, quote_until: i.quote_until, created_at: i.created_at }, messages: messages.map((m) => ({ id: m.id, sender: m.sender, kind: m.kind, body: m.body, created_at: m.created_at })) };
});
on('public', 'POST /public/inquiries/:token/reply', async (c) => {
  const b = parse(z.object({ body: text(3000).default(''), decision: z.enum(['accept', 'decline']).nullable().default(null) }).refine((v) => v.decision || v.body, { path: ['body'], message: REQUIRED }), c.body);
  const i = await byToken(c);
  const p = or404(await c.db.find('providers', { id: i.provider_id }));
  if (b.decision) {
    if (i.status !== 'quote_sent') throw new ApiError(409, 'state', 'Ce devis n’attend plus de réponse.');
    await c.db.update('inquiries', i.id, { status: b.decision === 'accept' ? 'accepted' : 'rejected', updated_at: c.stamp });
    if (b.decision === 'accept') await book(c.db, i);
    await notify(c, p.id, b.decision === 'accept' ? 'quote_accepted' : 'quote_declined', { name: i.customer_name }, `demandes:${i.id}`);
  }
  if (b.body) {
    await c.db.insert('messages', { provider_id: p.id, inquiry_id: i.id, sender: 'customer', body: b.body, emailed: true, seen: false, created_at: c.stamp });
    await notify(c, p.id, 'message', { name: i.customer_name }, `demandes:${i.id}`);
  }
  await alertProvider(c, p, 'email_message', `MOUNASABATI : réponse de ${i.customer_name}`, `${b.decision === 'accept' ? 'Devis accepté.\n' : b.decision === 'decline' ? 'Devis refusé.\n' : ''}${b.body}\n\n${c.ctx.appUrl}/#demandes`);
  return {};
});

// --- provider: dashboard ---
/** One reminder per renewal date, in the 7 days before it. */
async function renewalNotice(c: Call, sub: Subscription) {
  if (!sub.renews_at || sub.renews_at < c.today || sub.renews_at > addDays(c.today, 7)) return;
  const known = await c.db.list('notifications', { kind: 'renewal' });
  if (!known.some((n) => n.params.date === sub.renews_at)) await notify(c, c.pid, 'renewal', { date: sub.renews_at, plan: PLANS[sub.plan].name }, 'abonnement');
}
const sum = (rows: { count: number }[]) => rows.reduce((n, r) => n + r.count, 0);
on('provider', 'GET /me', async (c) => {
  const [provider, subscription] = [or404(await c.db.find('providers', { id: c.pid })), await subOf(c.db, c.pid)];
  await renewalNotice(c, subscription);
  const [notifications, messages, inquiries, services, media] = await Promise.all([c.db.count('notifications', { seen: false }), c.db.count('messages', { seen: false }), c.db.count('inquiries', { status: 'new' }), c.db.count('services'), c.db.count('media')]);
  return { provider, subscription, live: isLive(subscription, c.today), counts: { notifications, messages, inquiries, services, media } };
});
on('provider', 'GET /overview', async (c) => {
  const from = addDays(c.today, -59), mid = addDays(c.today, -29);
  const [provider, services, inquiries, stats, activity, mediaCount] = await Promise.all([c.db.find('providers', { id: c.pid }), c.db.list('services'), c.db.list('inquiries', {}, { order: 'created_at', desc: true }), c.db.list('stats', {}, { gte: { day: from } }), c.db.list('activity', {}, { order: 'created_at', desc: true, limit: 6 }), c.db.count('media')]);
  const pair = (kind: string) => { const r = stats.filter((s) => s.kind === kind); return { now: sum(r.filter((s) => s.day >= mid)), before: sum(r.filter((s) => s.day < mid)) }; };
  const got = (a: string, b: string) => inquiries.filter((i) => dayOf(i.created_at) >= a && dayOf(i.created_at) < b).length;
  const days = Array.from({ length: 30 }, (_, i) => addDays(mid, i));
  const by = (kind: string) => days.map((d) => sum(stats.filter((s) => s.kind === kind && s.day === d)));
  return {
    kpis: {
      services: services.filter((s) => s.status === 'published' && s.active).length, inquiries: inquiries.length,
      inquiries30: { now: got(mid, addDays(c.today, 1)), before: got(from, mid) },
      waiting: inquiries.filter((i) => i.status === 'new' || i.status === 'in_progress').length, accepted: inquiries.filter((i) => i.status === 'accepted' || i.status === 'completed').length,
      views: pair('profile_view'), favorites: pair('favorite'),
    },
    series: { days, views: by('profile_view'), favorites: by('favorite'), inquiries: days.map((d) => inquiries.filter((i) => dayOf(i.created_at) === d).length) },
    recent: inquiries.slice(0, 5), activity, completion: completion(or404(provider), services.filter((s) => s.status === 'published').length, mediaCount),
  };
});

// --- provider: profile ---
on('provider', 'PATCH /profile', async (c) => {
  const b = parse(profileShape, c.body);
  await checkFiles(c, b.logo_url ?? '', b.cover_url ?? '');
  const before = or404(await c.db.find('providers', { id: c.pid }));
  const patch: Partial<Provider> = { ...b, ...(b.category ? { categories: (b.categories ?? before.categories).filter((x) => x !== b.category) } : {}) };
  if (b.email && b.email !== before.email) patch.email_verified = false;
  if (b.phone && b.phone !== before.phone) patch.phone_verified = false;
  const provider = await c.db.update('providers', c.pid, patch);
  await log(c, 'profile');
  return { provider };
});
on('provider', 'GET /preview', async (c) => profileView(c.db, or404(await c.db.find('providers', { id: c.pid }))));

// --- provider: services and packages (same rules) ---
type ItemTable = 'services' | 'packages';
const CONTENT: Record<ItemTable, string[]> = { services: ['title', 'category', 'description', 'cover_url', 'gallery'], packages: ['name', 'description', 'cover_url', 'service_ids', 'extras'] };
async function room(c: Call, table: ItemTable) {
  const limits = PLANS[(await subOf(c.db, c.pid)).plan];
  if (table === 'packages' && !limits.packages) throw new ApiError(403, 'plan', 'Les packs sont inclus à partir du plan Pro.');
  if (table === 'services' && limits.services !== null && (await c.db.count('services')) >= limits.services) throw new ApiError(403, 'plan', `Votre plan ${limits.name} permet ${limits.services} services.`);
}
const nameOf = (item: any) => (item.title ?? item.name) as string;
for (const table of ['services', 'packages'] as const) {
  const read = async (c: Call) => {
    const { submit, ...b } = table === 'services' ? parse(serviceShape, c.body) : parse(packShape, c.body);
    const x = b as any;
    await checkFiles(c, x.cover_url, ...(x.gallery ?? []));
    if (x.price_type === 'quote') x.price = null;
    if (x.service_ids) { const own = new Set((await c.db.list('services')).map((s) => s.id)); x.service_ids = x.service_ids.filter((id: string) => own.has(id)); }
    return { submit, item: x };
  };
  on('provider', `GET /${table}`, async (c) => ({ items: await c.db.list(table, {}, { order: 'created_at', desc: true }) }));
  on('provider', `POST /${table}`, async (c) => {
    const { submit, item } = await read(c);
    await room(c, table);
    const row = await c.db.insert(table, { ...item, status: submit ? 'pending' : 'draft', created_at: c.stamp, updated_at: c.stamp } as any);
    await log(c, submit ? 'submitted' : 'draft', { name: nameOf(row) });
    return { item: row };
  });
  on('provider', `PATCH /${table}/:id`, async (c) => {
    const old = or404(await c.db.find(table, { id: c.p.id } as any)) as any;
    const { submit, item } = await read(c);
    const changed = CONTENT[table].some((k) => JSON.stringify(old[k]) !== JSON.stringify(item[k]));
    // Published content that changes goes back to the MOUNASABATI team; prices and availability do not.
    const status = old.status === 'published' ? (changed ? 'pending' : 'published') : submit ? 'pending' : old.status === 'pending' ? 'pending' : 'draft';
    const row = await c.db.update(table, old.id, { ...item, status, ...(status === 'pending' ? { review_note: '' } : {}), updated_at: c.stamp } as any);
    await log(c, status === 'pending' && old.status !== 'pending' ? 'submitted' : 'edited', { name: nameOf(row) });
    return { item: row };
  });
  on('provider', `POST /${table}/:id/duplicate`, async (c) => {
    const old = or404(await c.db.find(table, { id: c.p.id } as any)) as any;
    await room(c, table);
    const { id: _id, ...rest } = old;
    const key = table === 'services' ? 'title' : 'name';
    return { item: await c.db.insert(table, { ...rest, [key]: `${old[key]} (copie)`.slice(0, 120), status: 'draft', review_note: '', created_at: c.stamp, updated_at: c.stamp } as any) };
  });
  on('provider', `POST /${table}/:id/active`, async (c) => {
    const { active } = parse(z.object({ active: z.boolean() }), c.body);
    return { item: or404(await c.db.update(table, c.p.id, { active, updated_at: c.stamp } as any)) };
  });
  on('provider', `DELETE /${table}/:id`, async (c) => {
    const old = or404(await c.db.find(table, { id: c.p.id } as any));
    await c.db.remove(table, c.p.id);
    await log(c, 'deleted', { name: nameOf(old) });
    return {};
  });
}

// --- provider: gallery ---
on('provider', 'GET /gallery', async (c) => ({ albums: await c.db.list('albums', {}, { order: 'position' }), media: await c.db.list('media', {}, { order: 'position' }), limit: PLANS[(await subOf(c.db, c.pid)).plan].media }));
on('provider', 'POST /albums', async (c) => ({ album: await c.db.insert('albums', { name: parse(z.object({ name: need(80) }), c.body).name, position: await c.db.count('albums') }) }));
on('provider', 'PATCH /albums/:id', async (c) => ({ album: or404(await c.db.update('albums', c.p.id, { name: parse(z.object({ name: need(80) }), c.body).name })) }));
on('provider', 'DELETE /albums/:id', async (c) => { if (!(await c.db.remove('albums', c.p.id))) throw missing(); return {}; });
on('provider', 'POST /media', async (c) => {
  const b = parse(z.object({ url: file.min(1), name: text(200).default(''), size: z.number().int().min(0).default(0), kind: z.enum(['image', 'video']), album_id: z.string().nullable().default(null) }), c.body);
  await checkFiles(c, b.url);
  const limits = PLANS[(await subOf(c.db, c.pid)).plan], count = await c.db.count('media');
  if (limits.media !== null && count >= limits.media) { await c.ctx.removeFile(b.url); throw new ApiError(403, 'plan', `Votre plan ${limits.name} permet ${limits.media} photos et vidéos.`); }
  if (b.album_id) or404(await c.db.find('albums', { id: b.album_id }));
  const last = (await c.db.list('media', {}, { order: 'position', desc: true, limit: 1 }))[0];
  return { media: await c.db.insert('media', { ...b, position: (last?.position ?? -1) + 1, is_cover: count === 0 && b.kind === 'image', created_at: c.stamp }) };
});
on('provider', 'PUT /media/order', async (c) => {
  const { ids } = parse(z.object({ ids: z.array(z.string()).max(1000) }), c.body);
  // Only the given items swap places: the others keep theirs.
  const own = (await c.db.list('media', {}, { order: 'position' })).filter((m) => ids.includes(m.id));
  const places = own.map((m) => m.position), order = ids.filter((id) => own.some((m) => m.id === id));
  for (const [i, id] of order.entries()) await c.db.update('media', id, { position: places[i] });
  return {};
});
on('provider', 'PATCH /media/:id', async (c) => {
  const { album_id } = parse(z.object({ album_id: z.string().nullable() }), c.body);
  if (album_id) or404(await c.db.find('albums', { id: album_id }));
  return { media: or404(await c.db.update('media', c.p.id, { album_id })) };
});
on('provider', 'POST /media/:id/cover', async (c) => {
  const m = or404(await c.db.find('media', { id: c.p.id }));
  if (m.kind !== 'image') throw new ApiError(422, 'kind', 'Choisissez une photo pour la couverture.');
  for (const x of await c.db.list('media', { is_cover: true })) await c.db.update('media', x.id, { is_cover: false });
  await c.db.update('media', m.id, { is_cover: true });
  return {};
});
on('provider', 'DELETE /media/:id', async (c) => {
  const m = or404(await c.db.find('media', { id: c.p.id }));
  await c.db.remove('media', m.id);
  // The file stays when a service, a package or the profile still shows it.
  const [p, services, packs] = await Promise.all([c.db.find('providers', { id: c.pid }), c.db.list('services'), c.db.list('packages')]);
  const used = [p!.logo_url, p!.cover_url, ...services.flatMap((s) => [s.cover_url, ...s.gallery]), ...packs.map((x) => x.cover_url)].includes(m.url);
  if (!used) await c.ctx.removeFile(m.url);
  return {};
});

// --- provider: quote requests and clients ---
on('provider', 'GET /inquiries', async (c) => ({ items: await c.db.list('inquiries', {}, { order: 'created_at', desc: true }), unread: (await c.db.list('messages', { seen: false })).map((m) => m.inquiry_id) }));
on('provider', 'GET /inquiries/:id', async (c) => {
  const inquiry = or404(await c.db.find('inquiries', { id: c.p.id }));
  const messages = await c.db.list('messages', { inquiry_id: inquiry.id }, { order: 'created_at' });
  for (const m of messages) if (!m.seen) await c.db.update('messages', m.id, { seen: true });
  return { inquiry, messages, link: `${c.ctx.appUrl}/suivi/${inquiry.token}` };
});
on('provider', 'PATCH /inquiries/:id', async (c) => {
  const { status } = parse(z.object({ status: z.enum(INQUIRY_STATUS) }), c.body);
  const old = or404(await c.db.find('inquiries', { id: c.p.id }));
  if (status === 'quote_sent' && old.quote_amount === null) throw new ApiError(422, 'quote', 'Envoyez d’abord un devis.');
  const inquiry = await c.db.update('inquiries', old.id, { status, updated_at: c.stamp });
  if (status === 'accepted') await book(c.db, old);
  await log(c, 'status', { name: old.customer_name });
  return { inquiry };
});
async function reply(c: Call, kind: 'message' | 'quote', body: string, extra: Partial<Parameters<Repo['update']>[2]> & Record<string, unknown>) {
  const old = or404(await c.db.find('inquiries', { id: c.p.id }));
  const p = or404(await c.db.find('providers', { id: c.pid }));
  const emailed = await c.ctx.mail(old.customer_email, `${kind === 'quote' ? 'Votre devis' : 'Réponse'} de ${p.name}`, `Bonjour ${old.customer_name},\n\n${body}\n\nVoir et répondre : ${c.ctx.appUrl}/suivi/${old.token}\n\n${p.name}, sur MOUNASABATI`);
  const message = await c.db.insert('messages', { inquiry_id: old.id, sender: 'provider', kind, body, emailed, created_at: c.stamp });
  const inquiry = await c.db.update('inquiries', old.id, { status: old.status === 'new' ? 'in_progress' : old.status, updated_at: c.stamp, ...extra } as any);
  await log(c, kind === 'quote' ? 'quote' : 'reply', { name: old.customer_name });
  return { inquiry, message, emailed };
}
on('provider', 'POST /inquiries/:id/messages', async (c) => reply(c, 'message', parse(z.object({ body: need(3000) }), c.body).body, {}));
on('provider', 'POST /inquiries/:id/quote', async (c) => {
  const b = parse(z.object({ amount: amount.min(1, 'Écrivez un montant.'), text: need(3000), until: day.nullable().default(null) }), c.body);
  if (b.until && b.until < c.today) throw new ApiError(422, 'invalid', 'Vérifiez les champs signalés.', { until: 'Choisissez une date à venir.' });
  return reply(c, 'quote', `${b.text}\n\nTotal : ${b.amount.toLocaleString('fr-FR')} MAD${b.until ? `\nValable jusqu’au ${b.until.split('-').reverse().join('/')}` : ''}`, { quote_amount: b.amount, quote_text: b.text, quote_until: b.until, status: 'quote_sent' });
});
on('provider', 'GET /clients', async (c) => ({ items: await c.db.list('clients', {}, { order: 'created_at', desc: true }), inquiries: (await c.db.list('inquiries', {}, { order: 'created_at', desc: true })).map((i) => ({ id: i.id, client_id: i.client_id, event_type: i.event_type, event_date: i.event_date, status: i.status, quote_amount: i.quote_amount })) }));
on('provider', 'POST /clients', async (c) => ({ item: await c.db.insert('clients', { ...parse(clientShape, c.body), created_at: c.stamp }) }));
on('provider', 'PATCH /clients/:id', async (c) => ({ item: or404(await c.db.update('clients', c.p.id, parse(clientShape, c.body))) }));
on('provider', 'DELETE /clients/:id', async (c) => { if (!(await c.db.remove('clients', c.p.id))) throw missing(); return {}; });

// --- provider: calendar ---
on('provider', 'GET /availability', async (c) => ({ items: await c.db.list('availability', {}, { order: 'day' }), events: (await c.db.list('inquiries')).filter((i) => i.event_date && !['rejected', 'completed'].includes(i.status)).map((i) => ({ id: i.id, day: i.event_date, name: i.customer_name, event_type: i.event_type, status: i.status })) }));
on('provider', 'PUT /availability', async (c) => {
  const b = parse(z.object({ days: z.array(day).min(1).max(120), status: z.enum(['free', 'blocked', 'booked']), note: text(200).default('') }), c.body);
  for (const d of new Set(b.days)) {
    const old = await c.db.find('availability', { day: d });
    if (b.status === 'free') { if (old) await c.db.remove('availability', old.id); } else if (old) await c.db.update('availability', old.id, { status: b.status, note: b.note }); else await c.db.insert('availability', { day: d, status: b.status, note: b.note });
  }
  return { items: await c.db.list('availability', {}, { order: 'day' }) };
});

// --- provider: statistics ---
on('provider', 'GET /stats', async (c) => {
  if (!PLANS[(await subOf(c.db, c.pid)).plan].stats) throw new ApiError(403, 'plan', 'Les statistiques sont incluses à partir du plan Pro.');
  const range = [30, 90, 365].includes(Number(c.q.range)) ? Number(c.q.range) : 30;
  const start = addDays(c.today, 1 - range), before = addDays(start, -range), firstMonth = addMonth(`${c.today.slice(0, 7)}-01`, -11);
  const [stats, inquiries, services] = await Promise.all([c.db.list('stats', {}, { gte: { day: before < firstMonth ? before : firstMonth } }), c.db.list('inquiries'), c.db.list('services')]);
  const period = (a: string, b: string) => {
    const s = stats.filter((r) => r.day >= a && r.day < b), views = sum(s.filter((r) => r.kind === 'profile_view'));
    const asked = inquiries.filter((i) => dayOf(i.created_at) >= a && dayOf(i.created_at) < b).length;
    return { views, service_views: sum(s.filter((r) => r.kind === 'service_view')), favorites: sum(s.filter((r) => r.kind === 'favorite')), inquiries: asked, conversion: views ? asked / views : null };
  };
  const now = stats.filter((r) => r.day >= start);
  const group = (rows: typeof stats, key: (r: (typeof stats)[number]) => string) => Object.entries(rows.reduce<Record<string, number>>((o, r) => { o[key(r)] = (o[key(r)] ?? 0) + r.count; return o; }, {})).sort((a, b) => b[1] - a[1]);
  const months = Array.from({ length: 12 }, (_, i) => addMonth(firstMonth, i).slice(0, 7));
  return {
    range, now: period(start, addDays(c.today, 1)), before: period(before, start),
    months: months.map((m) => ({ month: m, views: sum(stats.filter((r) => r.kind === 'profile_view' && r.day.startsWith(m))), inquiries: inquiries.filter((i) => dayOf(i.created_at).startsWith(m)).length })),
    services: group(now.filter((r) => r.kind === 'service_view' && r.service_id), (r) => r.service_id!).map(([id, count]) => ({ id, count, title: services.find((s) => s.id === id)?.title ?? '' })).filter((s) => s.title).slice(0, 6),
    cities: group(now.filter((r) => r.kind === 'profile_view'), (r) => r.city).map(([city, count]) => ({ city, count })).slice(0, 8),
  };
});

// --- provider: subscription, invoices, notifications, settings, verification ---
on('provider', 'GET /subscription', async (c) => ({ subscription: await subOf(c.db, c.pid), invoices: await c.db.list('invoices', {}, { order: 'issued_on', desc: true }), usage: { services: await c.db.count('services'), media: await c.db.count('media') } }));
on('provider', 'POST /subscription', async (c) => {
  const b = parse(z.object({ action: z.enum(['change', 'undo', 'cancel', 'resume']), plan: plan.optional() }), c.body);
  const sub = await subOf(c.db, c.pid);
  if (b.action === 'change' && (!b.plan || b.plan === sub.plan)) throw new ApiError(422, 'plan', 'Choisissez un autre plan.');
  // No payment is taken here: the MOUNASABATI team activates each change.
  const patch: Partial<Subscription> = b.action === 'change' ? { requested_plan: b.plan as PlanId } : b.action === 'undo' ? { requested_plan: null } : { cancel_at_end: b.action === 'cancel' };
  const subscription = await c.db.update('subscriptions', sub.id, patch);
  await log(c, b.action === 'change' ? 'plan' : 'subscription', { plan: PLANS[(b.plan ?? sub.plan) as PlanId].name });
  return { subscription };
});
on('provider', 'GET /notifications', async (c) => ({ items: await c.db.list('notifications', {}, { order: 'created_at', desc: true, limit: 100 }) }));
on('provider', 'POST /notifications/seen', async (c) => {
  const { ids } = parse(z.object({ ids: z.array(z.string()).nullable() }), c.body);
  for (const n of await c.db.list('notifications', { seen: false })) if (!ids || ids.includes(n.id)) await c.db.update('notifications', n.id, { seen: true });
  return {};
});
on('provider', 'PATCH /settings', async (c) => {
  const b = parse(z.object({ locale: z.enum(LOCALES).optional(), name: need(120).optional(), prefs: z.record(z.string().max(40), z.boolean()).optional() }), c.body);
  if (b.prefs) await c.db.update('providers', c.pid, { prefs: Object.fromEntries(Object.entries(b.prefs).slice(0, 10)) });
  const user = await c.db.update('users', c.user.id, { ...(b.locale ? { locale: b.locale } : {}), ...(b.name ? { name: b.name } : {}) });
  return { user: publicUser(user!) };
});
on('provider', 'POST /settings/password', async (c) => {
  const b = parse(z.object({ current: z.string().min(1, REQUIRED), password }), c.body);
  if (!(await c.ctx.verify(b.current, c.user.password_hash))) throw new ApiError(422, 'invalid', 'Vérifiez les champs signalés.', { current: 'Mot de passe actuel incorrect.' });
  await c.db.update('users', c.user.id, { password_hash: await c.ctx.hash(b.password) });
  const keep = await c.ctx.digest(c.sid!);
  for (const s of await c.db.list('sessions', { user_id: c.user.id })) if (s.id !== keep) await c.db.remove('sessions', s.id);
  return {};
});
on('provider', 'GET /verification', async (c) => ({ documents: await c.db.list('documents', {}, { order: 'created_at' }) }));
on('provider', 'POST /documents', async (c) => {
  const b = parse(z.object({ kind: z.enum(DOCUMENT_KINDS), name: need(200), file_key: need(3_000_000), size: z.number().int().min(0) }), c.body);
  await checkFiles(c, b.file_key);
  if ((await c.db.count('documents')) >= 12) throw new ApiError(422, 'limit', 'Vous avez déjà envoyé 12 documents. Supprimez-en un avant.');
  return { document: await c.db.insert('documents', { ...b, created_at: c.stamp }) };
});
on('provider', 'DELETE /documents/:id', async (c) => {
  const p = or404(await c.db.find('providers', { id: c.pid }));
  if (p.verification === 'under_review' || p.verification === 'verified') throw new ApiError(409, 'state', 'Ces documents sont déjà chez l’équipe MOUNASABATI.');
  const d = or404(await c.db.find('documents', { id: c.p.id }));
  await c.db.remove('documents', d.id);
  await c.ctx.removeFile(d.file_key);
  return {};
});
on('provider', 'POST /verification/submit', async (c) => {
  const p = or404(await c.db.find('providers', { id: c.pid })), docs = await c.db.list('documents');
  if (p.verification === 'under_review' || p.verification === 'verified') throw new ApiError(409, 'state', 'Votre dossier est déjà envoyé.');
  if (!docs.some((d) => d.kind === 'registration') || !docs.some((d) => d.kind === 'identity')) throw new ApiError(422, 'documents', 'Ajoutez un document d’entreprise et une pièce d’identité.');
  await log(c, 'verification');
  return { provider: await c.db.update('providers', c.pid, { verification: 'under_review', verification_note: '' }) };
});

// --- MOUNASABATI team ---
on('admin', 'GET /admin', async (c) => {
  const [providers, subscriptions, services, packages, documents] = await Promise.all([c.db.list('providers', {}, { order: 'created_at', desc: true }), c.db.list('subscriptions'), c.db.list('services', { status: 'pending' }, { order: 'updated_at' }), c.db.list('packages', { status: 'pending' }, { order: 'updated_at' }), c.db.list('documents')]);
  return { providers: providers.map((p) => ({ ...p, subscription: subscriptions.find((s) => s.provider_id === p.id) ?? null, documents: documents.filter((d) => d.provider_id === p.id) })), services, packages };
});
for (const table of ['services', 'packages'] as const) on('admin', `POST /admin/${table}/:id`, async (c) => {
  const b = parse(z.object({ decision: z.enum(['publish', 'reject']), note: text(500).default('') }).refine((v) => v.decision === 'publish' || v.note, { path: ['note'], message: 'Expliquez au prestataire ce qu’il doit corriger.' }), c.body);
  const old = or404(await c.db.find(table, { id: c.p.id } as any)) as Service | Pack;
  await c.db.update(table, old.id, { status: b.decision === 'publish' ? 'published' : 'rejected', review_note: b.note, updated_at: c.stamp } as any);
  await notify(c, old.provider_id, b.decision === 'publish' ? 'approved' : 'refused', { name: nameOf(old), note: b.note }, table === 'services' ? 'services' : 'packs');
  const p = await c.db.find('providers', { id: old.provider_id });
  if (p) await alertProvider(c, p, 'email_review', `MOUNASABATI : ${nameOf(old)}`, b.decision === 'publish' ? 'Votre publication est en ligne.' : `Votre publication doit être corrigée : ${b.note}`);
  return {};
});
on('admin', 'POST /admin/providers/:id', async (c) => {
  const b = parse(z.object({ status: z.enum(['active', 'suspended']).optional(), verification: z.enum(VERIFICATION).optional(), note: text(500).default(''), email_verified: z.boolean().optional(), phone_verified: z.boolean().optional() }), c.body);
  if ((b.verification === 'more_documents' || b.verification === 'rejected') && !b.note) throw new ApiError(422, 'invalid', 'Vérifiez les champs signalés.', { note: 'Expliquez au prestataire ce qu’il doit corriger.' });
  const { note, ...patch } = b;
  const p = or404(await c.db.update('providers', c.p.id, { ...patch, ...(b.verification ? { verification_note: note } : {}) }));
  if (b.verification) await notify(c, p.id, 'verification', { status: b.verification, note }, 'verification');
  return {};
});
on('admin', 'POST /admin/providers/:id/subscription', async (c) => {
  const b = parse(z.object({ action: z.enum(['trial', 'activate', 'end']) }), c.body);
  const sub = await subOf(c.db, c.p.id);
  if (b.action === 'trial' && (sub.status !== 'pending' || sub.promo_code !== PROMO_CODE)) throw new ApiError(409, 'state', 'Le mois offert est réservé aux nouveaux prestataires qui ont donné le code.');
  const next: Partial<Subscription> = b.action === 'end' ? { status: 'cancelled', renews_at: c.today, requested_plan: null } : { status: b.action === 'trial' ? 'trial' : 'active', plan: sub.requested_plan ?? sub.plan, requested_plan: null, cancel_at_end: false, started_at: sub.started_at ?? c.today, renews_at: addMonth(c.today) };
  const s = await c.db.update('subscriptions', sub.id, next);
  await notify(c, c.p.id, 'subscription', { status: s!.status, plan: PLANS[s!.plan].name, date: s!.renews_at ?? '' }, 'abonnement');
  return {};
});
on('admin', 'POST /admin/announcements', async (c) => {
  const b = parse(z.object({ title: need(120), body: need(1000) }), c.body);
  const providers = await c.db.list('providers', { status: 'active' });
  for (const p of providers) await notify(c, p.id, 'announcement', b, 'notifications');
  return { sent: providers.length };
});

// ---------- entry point ----------
export const SESSION_DAYS = 30;
export async function handle(ctx: Ctx, req: Req): Promise<Res> {
  try {
    const parts = req.path.split('/').filter(Boolean);
    const found = routes.filter((r) => r.parts.length === parts.length && r.parts.every((s, i) => s.startsWith(':') || s === parts[i]));
    // A fixed path ("media/order") wins over a parameter ("media/:id").
    const route = found.filter((r) => r.method === req.method).sort((a, b) => a.parts.filter((s) => s.startsWith(':')).length - b.parts.filter((s) => s.startsWith(':')).length)[0];
    if (!route) throw new ApiError(found.length ? 405 : 404, 'not_found', 'Élément introuvable.');
    const p = Object.fromEntries(route.parts.flatMap((s, i) => (s.startsWith(':') ? [[s.slice(1), decodeURIComponent(parts[i])]] : [])));
    const stamp = ctx.now().toISOString(), system = ctx.repo('system');
    let user: User | null = null;
    if (route.access !== 'public') {
      user = await userOf(ctx, req.sid);
      if (!user) throw new ApiError(401, 'session', 'Connectez-vous pour continuer.');
      if (user.role !== route.access) throw new ApiError(403, 'role', 'Cette page ne fait pas partie de votre compte.');
      if (route.access === 'provider' && (await system.find('providers', { id: user.provider_id! }))?.status !== 'active') throw new ApiError(403, 'suspended', 'Ce compte est suspendu. Contactez MOUNASABATI.');
    }
    // The access level of the route decides what the database lets the handler see.
    const db = route.access === 'public' ? system : route.access === 'admin' ? ctx.repo('admin') : ctx.repo({ provider: user!.provider_id! });
    const sign = async (u: User) => { const token = ctx.token(); await system.insert('sessions', { id: await ctx.digest(token), user_id: u.id, expires_at: new Date(ctx.now().getTime() + SESSION_DAYS * 86_400_000).toISOString() }); return token; };
    const out = await route.run({ ctx, db, p, q: req.query ?? {}, body: req.body, user: user!, pid: user?.provider_id ?? '', today: dayOf(ctx.now()), stamp, city: req.city ?? '', sid: req.sid ?? null, sign });
    const { session, ...data } = out ?? {};
    return { status: 200, data, ...(session !== undefined ? { session } : {}) };
  } catch (e) {
    if (e instanceof ApiError) return { status: e.status, data: { error: e.message, code: e.code, fields: e.fields } };
    throw e;
  }
}
export async function userOf(ctx: Ctx, sid?: string | null): Promise<User | null> {
  if (!sid) return null;
  const system = ctx.repo('system'), session = await system.find('sessions', { id: await ctx.digest(sid) });
  if (!session || session.expires_at < ctx.now().toISOString()) return null;
  return system.find('users', { id: session.user_id });
}
on('public', 'GET /auth/me', async (c) => { const u = await userOf(c.ctx, c.sid); return { user: u ? publicUser(u) : null }; });
