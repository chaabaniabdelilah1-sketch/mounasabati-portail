# MOUNASABATI, espace prestataire

Portail où chaque prestataire gère son entreprise : profil, services, packs, galerie, demandes de devis, clients, agenda, statistiques, abonnement. Il contient aussi l'écran de l'équipe MOUNASABATI (validation, vérification, abonnements, annonces), la page publique de chaque prestataire et la page de suivi du client.

## Mettre en ligne sur Render

Le fichier `render.yaml` décrit tout : le site, la base PostgreSQL 16 et le disque des photos, à Francfort. Ce sont des services payants, facturés par Render.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/chaabaniabdelilah1-sketch/mounasabati-portail)

1. Cliquer sur le bouton ci-dessus et se connecter à Render. Si le dépôt devient privé : **New > Blueprint**, puis choisir ce dépôt.
2. Render demande deux valeurs : `ADMIN_EMAIL` et `ADMIN_PASSWORD` (12 caractères au moins). C'est le premier compte de l'équipe, créé au démarrage. Changer ensuite `ADMIN_PASSWORD` dans Render ne change pas le mot de passe du compte.
3. Quand le site est prêt, ouvrir son adresse `https://….onrender.com/connexion` et se connecter avec ce compte.
4. Dans Shopify : **Boutique en ligne > Thèmes > Personnaliser > Paramètres du thème > Mounasabati**, coller l'adresse dans « Adresse de l'espace prestataire ». Les boutons d'inscription ouvrent alors l'espace, et les prestataires actifs s'affichent dans la boutique.
5. Emails (réponses aux clients, mot de passe oublié) : ajouter `SMTP_URL` et `MAIL_FROM` dans les variables du site. Sans eux, aucun email ne part.
6. Nom de domaine : l'ajouter dans Render, mettre `APP_URL` à cette adresse, puis changer l'adresse dans Shopify.

## Mettre en ligne ailleurs

Il faut Node 22 (ou Docker), une base PostgreSQL 16, un dossier permanent pour les photos et une adresse en HTTPS.

1. Créer la base avec un compte normal, pas superutilisateur. Le serveur refuse de démarrer sinon, car la séparation des données entre prestataires en dépend.
2. Copier `.env.example` vers `.env` et le remplir.
3. `npm ci && npm run build && npm start`. Les tables se créent au premier démarrage. Avec Docker : `docker build -t portail .` puis lancer l'image avec les mêmes variables et un volume sur `/data`.
4. Sauvegarder chaque jour la base et le dossier `UPLOAD_DIR`.

`npm run admin` crée un autre compte de l'équipe, ou change son mot de passe (`ADMIN_EMAIL`, `ADMIN_PASSWORD`). Avec Docker : `docker exec -e ADMIN_EMAIL=… -e ADMIN_PASSWORD=… CONTENEUR node dist/admin.js`.

## Lien avec la boutique Shopify

- `/inscription?plan=pro&code=…&langue=ar` et `/connexion` sont les adresses ouvertes par la boutique.
- `GET /api/public/providers` donne les prestataires actifs à la boutique : Premium d'abord, puis Pro, puis Starter. Filtres : `category`, `city`, `max`, `featured=1`, `limit`. Aucun email ni téléphone n'y figure. La réponse est gardée 1 minute.
- Seules les adresses de `STOREFRONT_ORIGINS` peuvent la lire depuis un navigateur. Si la boutique prend un nom de domaine, l'ajouter à cette liste, avec l'ancienne adresse séparée par une virgule, et mettre la nouvelle dans `STORE_URL`.

`GET /sante` répond `ok` quand le serveur et la base fonctionnent.

## Travailler sur le code

- `npm run dev` (serveur) et `npm run dev:web` (interface).
- `npm test` : tests sur une vraie base, donnée par `TEST_DATABASE_URL`. Son nom doit contenir « test » : elle est vidée.
- `npm run build:demo` : version de démonstration sans serveur, dans `dist/demo`.
- `DEMO_PASSWORD=… npm run demo-data` : met les comptes fictifs dans une base de test, jamais sur le vrai site.

| Dossier | Contenu |
| --- | --- |
| `core/` | Règles, données et routes de l'API, communes au serveur et à la démo |
| `server/` | Serveur, base PostgreSQL (`schema.sql`), fichiers, emails |
| `web/src/` | Interface React ; `locales/` contient l'arabe et l'anglais |
| `test/` | Tests |

## Paiements

Aucun paiement n'est pris. Un prestataire demande un plan, l'équipe l'active depuis son écran après avoir reçu le paiement. Pour automatiser : choisir le prestataire de paiement et les règles de facturation, puis créer les factures et appeler l'action `activate` depuis sa notification serveur.

## Règles à connaître

- Prix et limites des plans : `PLANS` dans `core/schema.ts`. Le code promo est `PROMO_CODE`.
- Un service passe de brouillon à « en attente », puis publié ou à corriger. Changer le texte ou les photos d'un service publié le renvoie en validation ; changer le prix, non.
- Numéros affichés dans le centre d'aide : `web/src/config.ts`.
