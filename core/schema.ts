// Single source of truth for the data model: used by the PostgreSQL store, the in-memory store and the interface.

export const CATEGORIES = ['Salles et lieux', 'Décoration et fleurs', 'Traiteurs', 'Negafa et tenues traditionnelles', 'Beauté et mise en beauté', 'Photographie et vidéo', 'Animation et musique', 'Transport événementiel', 'Location de matériel', 'Invitations et cadeaux', 'Agences événementielles'] as const;
export const CITIES = ['Casablanca', 'Rabat', 'Marrakech', 'Fès', 'Tanger', 'Agadir', 'Meknès', 'Oujda', 'Tétouan', 'Laâyoune'] as const;
export const EVENTS = ['Mariage', 'Fiançailles', 'Anniversaire', 'Aqiqa et naissance', 'Fête privée', 'Événement professionnel'] as const;
export const DAYS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'] as const;

export const PRICE_TYPES = ['fixed', 'from', 'quote'] as const;
export const ITEM_STATUS = ['draft', 'pending', 'published', 'rejected'] as const;
export const INQUIRY_STATUS = ['new', 'in_progress', 'quote_sent', 'accepted', 'rejected', 'completed'] as const;
export const VERIFICATION = ['not_submitted', 'under_review', 'verified', 'more_documents', 'rejected'] as const;
export const DOCUMENT_KINDS = ['registration', 'identity', 'other'] as const;
export const SUBSCRIPTION_STATUS = ['pending', 'trial', 'active', 'cancelled'] as const;
export const LOCALES = ['fr', 'ar', 'en'] as const;
export const STAT_KINDS = ['profile_view', 'service_view', 'favorite'] as const;

export type PlanId = 'starter' | 'pro' | 'premium';
/** Limits are enforced by the API. `null` means unlimited. Photo limits of Pro and Premium are adjustable here. */
export const PLANS: Record<PlanId, { name: string; price: number; services: number | null; media: number | null; packages: boolean; stats: boolean; badge: boolean; features: string[] }> = {
  starter: { name: 'Starter', price: 99, services: 5, media: 10, packages: false, stats: false, badge: false, features: ['Profil entreprise', 'Jusqu’à 5 services', '10 photos dans la galerie', 'Demandes de devis'] },
  pro: { name: 'Pro', price: 259, services: 20, media: 100, packages: true, stats: true, badge: false, features: ['Tout le plan Starter', 'Jusqu’à 20 services', 'Galerie agrandie', 'Packs et offres', 'Statistiques', 'Visibilité renforcée'] },
  premium: { name: 'Premium', price: 349, services: null, media: 300, packages: true, stats: true, badge: true, features: ['Tout le plan Pro', 'Services illimités', 'Mise en avant sur la page d’accueil', 'Badge Premium', 'Support prioritaire'] },
};
export const PROMO_CODE = 'MOUNASABATI1M';

export interface Hours { open: boolean; from: string; to: string }
export interface Provider {
  id: string; slug: string; name: string; logo_url: string; cover_url: string; category: string; categories: string[]; description: string;
  city: string; address: string; phone: string; whatsapp: string; email: string; website: string; instagram: string; facebook: string;
  hours: Hours[]; status: 'active' | 'suspended'; verification: (typeof VERIFICATION)[number]; verification_note: string;
  email_verified: boolean; phone_verified: boolean; prefs: Record<string, boolean>; is_demo: boolean; created_at: string;
}
export interface User { id: string; email: string; password_hash: string; name: string; role: 'provider' | 'admin'; provider_id: string | null; locale: string; reset_hash: string; reset_expires: string | null; created_at: string }
export interface Session { id: string; user_id: string; expires_at: string }
export interface Service {
  id: string; provider_id: string; title: string; category: string; description: string; cover_url: string; gallery: string[]; price: number | null;
  price_type: (typeof PRICE_TYPES)[number]; location: string; availability: string; options: { name: string; price: number | null }[];
  status: (typeof ITEM_STATUS)[number]; active: boolean; review_note: string; created_at: string; updated_at: string;
}
export interface Pack {
  id: string; provider_id: string; name: string; description: string; cover_url: string; service_ids: string[]; extras: string[]; price: number | null; discount: number;
  valid_from: string | null; valid_to: string | null; conditions: string; status: (typeof ITEM_STATUS)[number]; active: boolean; review_note: string; created_at: string; updated_at: string;
}
export interface Album { id: string; provider_id: string; name: string; position: number }
export interface Media { id: string; provider_id: string; album_id: string | null; kind: 'image' | 'video'; url: string; name: string; size: number; is_cover: boolean; position: number; created_at: string }
export interface Inquiry {
  id: string; provider_id: string; client_id: string | null; token: string; customer_name: string; customer_email: string; customer_phone: string; event_type: string;
  event_date: string | null; event_city: string; guests: number | null; service_id: string | null; service_title: string; budget: number | null; message: string;
  status: (typeof INQUIRY_STATUS)[number]; quote_amount: number | null; quote_text: string; quote_until: string | null; created_at: string; updated_at: string;
}
export interface Message { id: string; provider_id: string; inquiry_id: string; sender: 'provider' | 'customer'; kind: 'message' | 'quote'; body: string; emailed: boolean; seen: boolean; created_at: string }
export interface Client { id: string; provider_id: string; name: string; email: string; phone: string; city: string; notes: string; created_at: string }
export interface Availability { id: string; provider_id: string; day: string; status: 'blocked' | 'booked'; note: string }
export interface Subscription { id: string; provider_id: string; plan: PlanId; status: (typeof SUBSCRIPTION_STATUS)[number]; started_at: string | null; renews_at: string | null; promo_code: string; requested_plan: PlanId | null; cancel_at_end: boolean; created_at: string }
export interface Invoice { id: string; provider_id: string; number: string; plan: PlanId; amount: number; issued_on: string; status: 'paid' | 'due' | 'offered'; is_demo: boolean }
export interface Notification { id: string; provider_id: string; kind: string; params: Record<string, string>; link: string; seen: boolean; created_at: string }
export interface Doc { id: string; provider_id: string; kind: (typeof DOCUMENT_KINDS)[number]; name: string; file_key: string; size: number; created_at: string }
export interface Stat { id: string; provider_id: string; day: string; kind: (typeof STAT_KINDS)[number]; service_id: string | null; city: string; count: number }
export interface Activity { id: string; provider_id: string; kind: string; params: Record<string, string>; created_at: string }

export interface Tables {
  users: User; sessions: Session; providers: Provider; services: Service; packages: Pack; albums: Album; media: Media; inquiries: Inquiry; messages: Message; clients: Client;
  availability: Availability; subscriptions: Subscription; invoices: Invoice; notifications: Notification; documents: Doc; stats: Stat; activity: Activity;
}
export type Table = keyof Tables;

/** Columns stored as JSON, and tables that do not belong to one provider. */
export const JSON_COLUMNS = new Set(['categories', 'hours', 'prefs', 'gallery', 'options', 'service_ids', 'extras', 'params']);
export const GLOBAL_TABLES = new Set<Table>(['users', 'sessions', 'providers']);

/** Default values: a new row always has every column. The keys are also the list of columns the PostgreSQL store accepts. */
export const DEFAULTS: { [K in Table]: Omit<Tables[K], 'id'> } = {
  users: { email: '', password_hash: '', name: '', role: 'provider', provider_id: null, locale: 'fr', reset_hash: '', reset_expires: null, created_at: '' },
  sessions: { user_id: '', expires_at: '' },
  providers: { slug: '', name: '', logo_url: '', cover_url: '', category: '', categories: [], description: '', city: '', address: '', phone: '', whatsapp: '', email: '', website: '', instagram: '', facebook: '', hours: [], status: 'active', verification: 'not_submitted', verification_note: '', email_verified: false, phone_verified: false, prefs: {}, is_demo: false, created_at: '' },
  services: { provider_id: '', title: '', category: '', description: '', cover_url: '', gallery: [], price: null, price_type: 'from', location: '', availability: '', options: [], status: 'draft', active: true, review_note: '', created_at: '', updated_at: '' },
  packages: { provider_id: '', name: '', description: '', cover_url: '', service_ids: [], extras: [], price: null, discount: 0, valid_from: null, valid_to: null, conditions: '', status: 'draft', active: true, review_note: '', created_at: '', updated_at: '' },
  albums: { provider_id: '', name: '', position: 0 },
  media: { provider_id: '', album_id: null, kind: 'image', url: '', name: '', size: 0, is_cover: false, position: 0, created_at: '' },
  inquiries: { provider_id: '', client_id: null, token: '', customer_name: '', customer_email: '', customer_phone: '', event_type: '', event_date: null, event_city: '', guests: null, service_id: null, service_title: '', budget: null, message: '', status: 'new', quote_amount: null, quote_text: '', quote_until: null, created_at: '', updated_at: '' },
  messages: { provider_id: '', inquiry_id: '', sender: 'provider', kind: 'message', body: '', emailed: false, seen: true, created_at: '' },
  clients: { provider_id: '', name: '', email: '', phone: '', city: '', notes: '', created_at: '' },
  availability: { provider_id: '', day: '', status: 'blocked', note: '' },
  subscriptions: { provider_id: '', plan: 'starter', status: 'pending', started_at: null, renews_at: null, promo_code: '', requested_plan: null, cancel_at_end: false, created_at: '' },
  invoices: { provider_id: '', number: '', plan: 'starter', amount: 0, issued_on: '', status: 'due', is_demo: false },
  notifications: { provider_id: '', kind: '', params: {}, link: '', seen: false, created_at: '' },
  documents: { provider_id: '', kind: 'other', name: '', file_key: '', size: 0, created_at: '' },
  stats: { provider_id: '', day: '', kind: 'profile_view', service_id: null, city: '', count: 0 },
  activity: { provider_id: '', kind: '', params: {}, created_at: '' },
};

/** Query on one table. A plain value is an equality; `gte`/`lt` compare text and dates. */
export type Where<T> = Partial<T>;
export interface ListOptions<T> { order?: keyof T & string; desc?: boolean; limit?: number; gte?: Partial<Record<keyof T & string, string>> }
export interface Repo {
  list<K extends Table>(table: K, where?: Where<Tables[K]>, options?: ListOptions<Tables[K]>): Promise<Tables[K][]>;
  find<K extends Table>(table: K, where: Where<Tables[K]>): Promise<Tables[K] | null>;
  insert<K extends Table>(table: K, row: Partial<Tables[K]>): Promise<Tables[K]>;
  update<K extends Table>(table: K, id: string, patch: Partial<Tables[K]>): Promise<Tables[K] | null>;
  remove<K extends Table>(table: K, id: string): Promise<boolean>;
  count<K extends Table>(table: K, where?: Where<Tables[K]>): Promise<number>;
  /** Adds to a daily counter, atomically. */
  bump(row: Omit<Stat, 'id'>): Promise<void>;
}
/** `system` serves sign-in and public pages, `admin` the MOUNASABATI team, and `{ provider }` one provider: it can only reach that provider's rows. */
export type Scope = 'system' | 'admin' | { provider: string };
