import { emptyData, type Data } from './memory.ts';
import { DAYS, DEFAULTS, type Service, type Table, type Tables } from './schema.ts';
import { addDays, addMonth, dayOf } from './util.ts';

export const DEMO = { provider: 'atelier@exemple.com', admin: 'equipe@exemple.com' };
const photo = (n: string) => `/demo/${n}.jpg`;

/** Fictional content only: invented businesses, people, addresses and figures, all flagged is_demo. */
export function demoData(now: Date, hash: { provider: string; admin: string }): Data {
  const data = emptyData(), today = dayOf(now);
  let n = 0;
  const add = <K extends Table>(table: K, row: Partial<Tables[K]>): Tables[K] => { const full = { id: `demo-${table}-${++n}`, ...DEFAULTS[table], ...row } as unknown as Tables[K]; (data[table] as Tables[K][]).push(full); return full; };
  const ago = (days: number, hours = 0) => new Date(now.getTime() - days * 86_400_000 - hours * 3_600_000).toISOString();
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const hours = DAYS.map((_, i) => ({ open: i < 6, from: '09:30', to: i === 5 ? '14:00' : '19:00' }));

  const farah = add('providers', {
    slug: 'atelier-farah', name: 'Atelier Farah', logo_url: photo('logo-atelier'), cover_url: photo('tables-patio'), category: 'Agences événementielles', categories: ['Décoration et fleurs', 'Location de matériel', 'Salles et lieux'],
    description: 'Nous imaginons et organisons mariages, fiançailles et réceptions, du premier rendez-vous au dernier invité : décoration florale, mobilier, lumière et coordination le jour J. Texte de démonstration.',
    city: 'Casablanca', address: 'Adresse de démonstration, quartier Gauthier', phone: '0600000000', whatsapp: '0600000000', email: DEMO.provider, website: 'https://exemple.com', instagram: 'atelier.exemple', facebook: '',
    hours, verification: 'under_review', email_verified: true, is_demo: true, created_at: ago(330),
  });
  const pid = farah.id;
  add('users', { email: DEMO.provider, password_hash: hash.provider, name: 'Compte démo', role: 'provider', provider_id: pid, created_at: ago(330) });
  add('users', { email: DEMO.admin, password_hash: hash.admin, name: 'Équipe MOUNASABATI (démo)', role: 'admin', created_at: ago(400) });
  add('subscriptions', { provider_id: pid, plan: 'pro', status: 'active', started_at: addMonth(addDays(today, 12), -4), renews_at: addDays(today, 12), promo_code: 'MOUNASABATI1M', created_at: ago(330) });

  const service = (days: number, row: Partial<Service>) => add('services', { provider_id: pid, status: 'published', created_at: ago(days), updated_at: ago(days / 2), location: 'Casablanca et région', ...row });
  const complete = service(300, { title: 'Organisation complète de mariage', category: 'Agences événementielles', cover_url: photo('table-palais'), gallery: [photo('tables-patio'), photo('table-longue'), photo('salle-lumiere')], price: 25000, price_type: 'from', availability: 'Toute l’année, 3 mois à l’avance', description: 'Budget, planning, choix des prestataires, décoration et présence de l’équipe pendant toute la réception. Un seul interlocuteur du début à la fin.', options: [{ name: 'Accueil des invités', price: 2500 }, { name: 'Repérage du lieu', price: null }] });
  const salon = service(280, { title: 'Salon des mariés et arche florale', category: 'Décoration et fleurs', cover_url: photo('arche-jardin'), gallery: [photo('salon-riad'), photo('salon-pastel'), photo('mur-fleuri')], price: 7500, price_type: 'from', availability: 'Du jeudi au dimanche', description: 'Canapé, arche en fleurs fraîches, lanternes dorées et tapis. Montage le matin, démontage après la fête.', options: [{ name: 'Fleurs supplémentaires', price: 1800 }] });
  const jour = service(210, { title: 'Coordination du jour J', category: 'Agences événementielles', cover_url: photo('salle-lumiere'), gallery: [photo('table-longue')], price: 6000, price_type: 'fixed', availability: 'Tous les jours', description: 'Vous avez tout préparé : nous faisons respecter l’horaire, accueillons les prestataires et réglons les imprévus.' });
  const tables = service(160, { title: 'Décoration de tables', category: 'Décoration et fleurs', cover_url: photo('banquet'), gallery: [photo('table-palais')], price: 350, price_type: 'from', availability: 'Du jeudi au dimanche', description: 'Centres de table, nappes, chandeliers et assiettes de présentation, prix par table de dix personnes.' });
  service(9, { title: 'Khaima et guirlandes lumineuses', category: 'Location de matériel', cover_url: photo('tente-guirlandes'), gallery: [photo('khaima')], price: null, price_type: 'quote', status: 'pending', availability: 'D’avril à octobre', description: 'Tente ou khaima, plancher, guirlandes et mobilier pour une réception en plein air.' });
  service(5, { title: 'Réception privée au riad', category: 'Salles et lieux', cover_url: photo('riad-nuit'), price: 18000, price_type: 'from', status: 'draft', location: 'Marrakech', description: 'Brouillon à compléter : capacité, horaires et conditions.' });
  service(20, { title: 'Mur fleuri pour photos', category: 'Décoration et fleurs', cover_url: photo('mur-fleuri'), price: 3200, price_type: 'fixed', status: 'rejected', review_note: 'Ajoutez les dimensions du mur et la durée de location.', description: 'Fond de fleurs pour les photos des invités, installé avant l’arrivée.' });

  add('packages', { provider_id: pid, name: 'Pack Mariage au riad', cover_url: photo('salon-riad'), description: 'Organisation, salon des mariés et tables décorées pour 150 invités.', service_ids: [complete.id, salon.id, tables.id], extras: ['15 tables décorées', 'Équipe de 6 personnes'], price: 42000, discount: 10, valid_from: addDays(today, -20), valid_to: addDays(today, 70), conditions: 'Acompte de 30 % à la réservation. Date modifiable jusqu’à 45 jours avant.', status: 'published', created_at: ago(60), updated_at: ago(20) });
  add('packages', { provider_id: pid, name: 'Pack Fiançailles', cover_url: photo('salon-pastel'), description: 'Salon décoré et coordination pour une soirée de 60 invités.', service_ids: [salon.id, jour.id], extras: [], price: 12500, discount: 0, conditions: 'Casablanca, Rabat et Mohammedia.', status: 'published', created_at: ago(90), updated_at: ago(40) });
  add('packages', { provider_id: pid, name: 'Pack Événement d’entreprise', cover_url: photo('table-longue'), description: 'Dîner assis, lumière et accueil des invités.', service_ids: [jour.id], extras: ['Signalétique'], price: 30000, discount: 0, status: 'draft', created_at: ago(4), updated_at: ago(4) });

  const albums = ['Mariages', 'Fiançailles', 'Réceptions'].map((name, position) => add('albums', { provider_id: pid, name, position }));
  ([['tables-patio', 0], ['arche-jardin', 1], ['table-palais', 0], ['salon-riad', 0], ['salon-pastel', 1], ['banquet', 2], ['riad-nuit', 2], ['mur-fleuri', 1], ['table-longue', 2], ['tente-guirlandes', 2], ['salle-lumiere', 0], ['khaima', 2]] as const)
    .forEach(([name, a], position) => add('media', { provider_id: pid, album_id: albums[a].id, url: photo(name), name: `${name}.jpg`, size: 420_000, is_cover: position === 0, position, created_at: ago(200 - position * 9) }));

  const people = [['Salma B.', 'Casablanca'], ['Youssef et Inès', 'Rabat'], ['Karima T.', 'Casablanca'], ['Société Exemple', 'Casablanca'], ['Nadia R.', 'Marrakech'], ['Hamza L.', 'Mohammedia'], ['Leïla M.', 'Rabat'], ['Omar D.', 'Tanger']];
  const clients = people.map(([name, city], i) => add('clients', { provider_id: pid, name, city, email: `client${i + 1}@exemple.com`, phone: `06000000${String(i + 1).padStart(2, '0')}`, notes: i === 1 ? 'Préfère WhatsApp le soir. Couleurs : ivoire et bordeaux.' : '', created_at: ago([1, 3, 6, 9, 16, 34, 55, 80][i]) }));
  type Ask = [number, string, number, Service | null, number | null, number | null, string, Tables['inquiries']['status'], number, number | null];
  const asks: Ask[] = [
    [0, 'Mariage', 96, complete, 40000, 180, 'Bonjour, nous nous marions au printemps à Casablanca et cherchons une organisation complète. Êtes-vous libres à cette date ?', 'new', 0.1, null],
    [1, 'Fiançailles', 41, salon, 9000, 60, 'Nous aimons beaucoup votre arche florale. Est-ce possible dans un appartement au 2e étage ?', 'in_progress', 2, null],
    [2, 'Anniversaire', 24, tables, 5000, 40, 'C’est pour les 60 ans de ma mère, une décoration simple dans les tons dorés.', 'new', 1.2, null],
    [3, 'Événement professionnel', 33, jour, 30000, 120, 'Dîner annuel de notre équipe : pouvez-vous coordonner la soirée et la décoration ?', 'quote_sent', 6, 28500],
    [4, 'Mariage', 128, complete, 60000, 220, 'Mariage dans un riad à Marrakech, deux soirées. Nous voudrions un premier rendez-vous.', 'accepted', 15, 54000],
    [5, 'Aqiqa et naissance', 12, tables, 3500, 35, 'Décoration de 4 tables pour une aqiqa à la maison.', 'accepted', 11, 3200],
    [6, 'Fiançailles', -10, salon, 8000, 70, 'Fiançailles à Rabat, salon des mariés et lumière douce.', 'completed', 52, 8200],
    [7, 'Mariage', 70, null, 15000, 200, 'Quel serait votre prix pour tout organiser à Tanger ?', 'rejected', 28, null],
    [2, 'Fête privée', -45, jour, 7000, 80, 'Coordination d’une fête de famille.', 'completed', 78, 6000],
  ];
  const inquiries = asks.map(([c, event_type, inDays, s, budget, guests, message, status, days, amount]) => add('inquiries', { provider_id: pid, client_id: clients[c].id, token: `demo-suivi-${c}-${Math.round(days)}~${pid}`, customer_name: clients[c].name, customer_email: clients[c].email, customer_phone: clients[c].phone, event_type, event_date: addDays(today, inDays), event_city: clients[c].city, guests, service_id: s?.id ?? null, service_title: s?.title ?? '', budget, message, status, quote_amount: amount, quote_text: amount ? 'Décoration, installation, équipe sur place et démontage.' : '', quote_until: amount ? addDays(today, 20) : null, created_at: ago(days), updated_at: ago(days / 2) }));
  const say = (i: number, sender: 'provider' | 'customer', body: string, days: number, kind: 'message' | 'quote' = 'message', seen = true) => add('messages', { provider_id: pid, inquiry_id: inquiries[i].id, sender, kind, body, seen, created_at: ago(days) });
  say(1, 'provider', 'Bonjour, oui, c’est possible : l’arche se monte en trois parties. Pouvez-vous m’envoyer la hauteur du plafond ?', 1.6);
  say(1, 'customer', 'Bonsoir, le plafond fait 2,80 m. Merci pour votre réponse rapide.', 0.2, 'message', false);
  say(3, 'provider', 'Coordination de la soirée, décoration des tables et accueil.\n\nTotal : 28 500 MAD', 4, 'quote');
  say(4, 'provider', 'Organisation complète sur deux soirées, équipe de 8 personnes.\n\nTotal : 54 000 MAD', 12, 'quote');
  say(4, 'customer', 'C’est parfait pour nous, nous acceptons le devis.', 10);
  add('availability', { provider_id: pid, day: addDays(today, 128), status: 'booked', note: 'Mariage : Nadia R.' });
  add('availability', { provider_id: pid, day: addDays(today, 12), status: 'booked', note: 'Aqiqa : Hamza L.' });
  for (const d of [5, 6, 7]) add('availability', { provider_id: pid, day: addDays(today, d), status: 'blocked', note: 'Congés' });

  const last = addDays(today, 12);
  ([[1, 'paid'], [2, 'paid'], [3, 'paid'], [4, 'offered']] as const).forEach(([m, status]) => add('invoices', { provider_id: pid, number: `DEMO-${String(5 - m).padStart(4, '0')}`, plan: 'pro', amount: status === 'offered' ? 0 : 259, issued_on: addMonth(last, -m), status, is_demo: true }));
  ([['inquiry', { name: 'Salma B.', event: 'Mariage' }, `demandes:${inquiries[0].id}`, 0.1, false], ['message', { name: 'Youssef et Inès' }, `demandes:${inquiries[1].id}`, 0.2, false], ['announcement', { title: 'Bienvenue dans votre espace prestataire', body: 'Complétez votre profil pour que les clients vous trouvent plus facilement.' }, 'notifications', 1, false], ['approved', { name: 'Décoration de tables', note: '' }, 'services', 3, true], ['refused', { name: 'Mur fleuri pour photos', note: 'Ajoutez les dimensions du mur et la durée de location.' }, 'services', 4, true], ['quote_accepted', { name: 'Nadia R.' }, `demandes:${inquiries[4].id}`, 10, true], ['payment', { number: 'DEMO-0004', amount: '259' }, 'facturation', 18, true]] as const)
    .forEach(([kind, params, link, days, seen]) => add('notifications', { provider_id: pid, kind, params: params as unknown as Record<string, string>, link, seen, created_at: ago(days) }));
  ([['inquiry', 'Salma B.', 0.1], ['reply', 'Youssef et Inès', 1.6], ['draft', 'Pack Événement d’entreprise', 4], ['quote', 'Société Exemple', 4.1], ['submitted', 'Khaima et guirlandes lumineuses', 9], ['status', 'Nadia R.', 10]] as const).forEach(([kind, name, days]) => add('activity', { provider_id: pid, kind, params: { name }, created_at: ago(days) }));
  add('documents', { provider_id: pid, kind: 'registration', name: 'registre-de-commerce-exemple.pdf', file_key: 'demo', size: 182_000, created_at: ago(3) });
  add('documents', { provider_id: pid, kind: 'identity', name: 'piece-identite-exemple.pdf', file_key: 'demo', size: 96_000, created_at: ago(3) });

  // Simulated visits for one year: more at weekends and in the wedding season.
  const cities = [['Casablanca', 0.36], ['Rabat', 0.19], ['Marrakech', 0.15], ['Tanger', 0.1], ['Fès', 0.08], ['Agadir', 0.06], ['', 0.06]] as const;
  const seen = [[complete, 0.4], [salon, 0.3], [tables, 0.18], [jour, 0.12]] as const;
  for (let d = 364; d >= 0; d--) {
    const day = addDays(today, -d), date = new Date(`${day}T12:00:00Z`), month = date.getUTCMonth(), week = [5, 6, 0].includes(date.getUTCDay()) ? 1.45 : 1;
    const views = (8 + 26 * (1 - d / 365)) * week * ([5, 6, 7].includes(month) ? 1.35 : 1) * (0.7 + rnd() * 0.6);
    for (const [city, share] of cities) { const count = Math.round(views * share * (0.6 + rnd() * 0.8)); if (count) add('stats', { provider_id: pid, day, kind: 'profile_view', city, count }); }
    for (const [s, share] of seen) { const count = Math.round(views * 0.62 * share * (0.6 + rnd() * 0.8)); if (count) add('stats', { provider_id: pid, day, kind: 'service_view', service_id: s.id, count }); }
    const likes = Math.round(views * 0.09 * rnd()); if (likes) add('stats', { provider_id: pid, day, kind: 'favorite', count: likes });
  }

  // A second business shows that accounts are separate, and gives the team screen something to review.
  const diafa = add('providers', { slug: 'dar-diafa', name: 'Dar Diafa Traiteur', cover_url: photo('buffet'), category: 'Traiteurs', description: 'Buffets et repas marocains pour vos réceptions. Texte de démonstration.', city: 'Rabat', address: 'Adresse de démonstration', phone: '0600000099', email: 'traiteur@exemple.com', hours, is_demo: true, created_at: ago(2) });
  add('users', { email: 'traiteur@exemple.com', password_hash: hash.provider, name: 'Compte démo 2', role: 'provider', provider_id: diafa.id, created_at: ago(2) });
  add('subscriptions', { provider_id: diafa.id, plan: 'starter', status: 'pending', promo_code: 'MOUNASABATI1M', created_at: ago(2) });
  add('services', { provider_id: diafa.id, title: 'Buffet marocain', category: 'Traiteurs', cover_url: photo('buffet'), gallery: [photo('tajine')], price: 220, price_type: 'from', location: 'Rabat, Salé, Témara', description: 'Méchoui, pastilla, salades et pâtisseries, prix par personne à partir de 50 invités.', status: 'pending', created_at: ago(1), updated_at: ago(1) });
  return data;
}
