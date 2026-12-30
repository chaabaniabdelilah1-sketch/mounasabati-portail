import { Bell, BadgeCheck, CalendarClock, CircleCheck, CircleX, CreditCard, FileText, Megaphone, MessageSquare, PencilLine, Sparkles, type LucideIcon } from 'lucide-react';
import type { Activity, Notification, Service } from '../../core/schema.ts';
import { date, mad, t } from './i18n';
import { ASK, CHECKED, SUB } from './ui';

type Line = { icon: LucideIcon; title: string; text: string; group: 'demandes' | 'compte' | 'annonces' };
export function notice(n: Notification): Line {
  const p = n.params;
  switch (n.kind) {
    case 'inquiry': return { icon: FileText, title: t('Nouvelle demande de devis'), text: `${p.name} : ${t(p.event)}`, group: 'demandes' };
    case 'message': return { icon: MessageSquare, title: t('Nouveau message'), text: p.name, group: 'demandes' };
    case 'quote_accepted': return { icon: CircleCheck, title: t('Devis accepté'), text: p.name, group: 'demandes' };
    case 'quote_declined': return { icon: CircleX, title: t('Devis refusé'), text: p.name, group: 'demandes' };
    case 'approved': return { icon: CircleCheck, title: t('Publication validée'), text: p.name, group: 'compte' };
    case 'refused': return { icon: PencilLine, title: t('Publication à corriger'), text: `${p.name} : ${p.note}`, group: 'compte' };
    case 'verification': return { icon: BadgeCheck, title: t('Vérification de l’entreprise'), text: [t(CHECKED[p.status as keyof typeof CHECKED][0]), p.note].filter(Boolean).join(' : '), group: 'compte' };
    case 'subscription': return { icon: CreditCard, title: t('Votre abonnement {plan}', { plan: p.plan }), text: t(SUB[p.status as keyof typeof SUB][0]), group: 'compte' };
    case 'renewal': return { icon: CalendarClock, title: t('Renouvellement de l’abonnement'), text: t('Votre plan {plan} se renouvelle le {date}.', { plan: p.plan, date: date(p.date) }), group: 'compte' };
    case 'payment': return { icon: CreditCard, title: t('Paiement enregistré'), text: `${p.number} : ${mad(Number(p.amount))}`, group: 'compte' };
    case 'announcement': return { icon: Megaphone, title: p.title, text: p.body, group: 'annonces' };
    case 'welcome': return { icon: Sparkles, title: t('Bienvenue sur MOUNASABATI'), text: t('Commencez par compléter votre profil.'), group: 'annonces' };
    default: return { icon: Bell, title: n.kind, text: '', group: 'annonces' };
  }
}
const ACTIVITY: Record<string, string> = { inquiry: 'Demande reçue', reply: 'Réponse envoyée', quote: 'Devis envoyé', status: 'Statut modifié', draft: 'Brouillon enregistré', submitted: 'Envoyé pour validation', edited: 'Modifié', deleted: 'Supprimé', profile: 'Profil mis à jour', plan: 'Changement de plan demandé', subscription: 'Abonnement modifié', verification: 'Documents envoyés pour vérification' };
export const activityText = (a: Activity) => ({ title: t(ACTIVITY[a.kind] ?? a.kind), text: a.params.name ?? a.params.plan ?? '' });
export const priceText = (s: Pick<Service, 'price' | 'price_type'>) => (s.price_type === 'quote' || s.price === null ? { before: '', price: t('Sur devis') } : { before: s.price_type === 'from' ? t('À partir de') : '', price: mad(s.price) });
export const askOptions = () => Object.entries(ASK).map(([k, v]) => [k, t(v[0])] as const);
