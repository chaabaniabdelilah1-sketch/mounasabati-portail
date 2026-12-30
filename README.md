# MOUNASABATI, espace prestataire

Portail où chaque prestataire gère son entreprise : profil, services, packs, galerie, demandes de devis, clients, agenda, statistiques, abonnement. Il contient aussi l'écran de l'équipe MOUNASABATI (validation, vérification, abonnements, annonces), la page publique de chaque prestataire et la page de suivi du client.

## Mettre en ligne sur Shopify

Le portail tourne dans le compte Shopify de la boutique, sur l'hébergement Oxygen inclus dans les plans payants (à partir de Basic, pas pendant l'essai gratuit). Les comptes, demandes et documents sont enregistrés dans l'espace privé de l'application MOUNASABATI ; les photos et vidéos dans **Contenu > Fichiers**.

1. **Créer l'application.** Dans le [Dev Dashboard](https://dev.shopify.com/dashboard/) : nouvelle application « MOUNASABATI », autorisations `read_files` et `write_files`, publier la version, puis l'installer sur la boutique. Dans ses réglages, garder ouverts l'identifiant client et la clé secrète.
2. **Créer la vitrine.** Installer le canal [Hydrogen](https://apps.shopify.com/hydrogen), créer une vitrine, la relier à ce dépôt GitHub.
3. **Fusionner la demande de Shopify.** Shopify ouvre ici une « pull request » qui ajoute son fichier de déploiement. La fusionner. Ensuite, chaque changement sur `main` se met en ligne tout seul.
4. **Remplir les variables** de l'environnement Production : `SHOPIFY_CLIENT_ID`, `SHOPIFY_CLIENT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` (12 caractères au moins). Puis redéployer : une variable changée ne compte qu'au déploiement suivant.
5. **Rendre l'adresse publique** : dans l'environnement Production, confidentialité de l'URL sur « Public ».
6. **Vérifier** : ouvrir `/sante` à l'adresse du portail. La page dit `ok`, ou nomme ce qui manque. Se connecter ensuite sur `/connexion` avec le compte de l'équipe ; il se crée à cette première connexion. Changer plus tard `ADMIN_PASSWORD` dans Shopify ne change pas le mot de passe du compte.
7. **Relier la boutique** : **Thèmes > Personnaliser > Paramètres du thème > Mounasabati**, « Adresse de l'espace prestataire ».

Emails (réponses aux clients, mot de passe oublié) : ajouter `BREVO_API_KEY` et `MAIL_FROM`. Sans eux, aucun email ne part.

**À savoir**

- Ne pas désinstaller l'application MOUNASABATI : Shopify effacerait les comptes et les demandes avec elle.
- Une vidéo devient lisible une minute ou deux après son envoi.
- Cette façon de garder les données convient au lancement et jusqu'à environ mille prestataires. Au-delà, passer à PostgreSQL (partie suivante) : le même code fonctionne avec, mais il faudra écrire le transfert des données.
- Le journal garde les 300 dernières notifications, les 200 dernières activités et 13 mois de statistiques par prestataire.

## Autre hébergement (facultatif)

Il faut Node 22 (ou Docker), une base PostgreSQL 16, un dossier permanent pour les photos et une adresse en HTTPS.

1. Créer la base avec un compte normal, pas superutilisateur. Le serveur refuse de démarrer sinon, car la séparation des données entre prestataires en dépend.
2. Copier `.env.example` vers `.env` et remplir la deuxième partie.
3. `npm ci && npm run node:build && npm run node:start`. Les tables se créent au premier démarrage. Avec Docker : `docker build -t portail .` puis lancer l'image avec les mêmes variables et un volume sur `/data`.
4. Sauvegarder chaque jour la base et le dossier `UPLOAD_DIR`.

`npm run node:admin` crée un autre compte de l'équipe, ou change son mot de passe (`ADMIN_EMAIL`, `ADMIN_PASSWORD`).

## Lien avec la boutique Shopify

- `/inscription?plan=pro&code=…&langue=ar` et `/connexion` sont les adresses ouvertes par la boutique.
- `GET /api/public/providers` donne les prestataires actifs à la boutique : Premium d'abord, puis Pro, puis Starter. Filtres : `category`, `city`, `max`, `featured=1`, `limit`. Aucun email ni téléphone n'y figure. La réponse est gardée 1 minute.
- Seule la boutique peut la lire depuis un navigateur : son adresse `myshopify.com` et `STORE_URL`. Si la boutique prend un nom de domaine, le mettre dans `STORE_URL`. (Autre hébergement : `STOREFRONT_ORIGINS`.)

`GET /sante` répond `ok` quand tout fonctionne.

## Travailler sur le code

- `npm run build` : pages dans `dist/client`, fichier du serveur pour Shopify dans `dist/server`.
- `npm run build && npm test` : tout le parcours sur le fichier envoyé à Shopify, face à une imitation de Shopify, puis dans MiniOxygen, le moteur de Shopify. `HOST=node npm test` refait le parcours sur Node et PostgreSQL ; la base est donnée par `TEST_DATABASE_URL`, son nom doit contenir « test » : elle est vidée.
- `npm run node:dev` (serveur) et `npm run node:web` (interface) pour travailler sur son ordinateur avec PostgreSQL.
- `npm run build:demo` : version de démonstration sans serveur, dans `dist/demo`.
- `DEMO_PASSWORD=… npm run node:demo-data` : met les comptes fictifs dans une base de test, jamais sur le vrai site.

| Dossier | Contenu |
| --- | --- |
| `core/` | Règles, données et routes de l'API, communes à tous les hébergements |
| `shopify/` | Hébergement Shopify : données, fichiers, mots de passe, entrée du site |
| `server/` | Autre hébergement : serveur Node, base PostgreSQL (`schema.sql`), fichiers, emails |
| `web/src/` | Interface React ; `locales/` contient l'arabe et l'anglais |
| `test/` | Tests |

## Paiements

Aucun paiement n'est pris. Un prestataire demande un plan, l'équipe l'active depuis son écran après avoir reçu le paiement. Pour automatiser : choisir le prestataire de paiement et les règles de facturation, puis créer les factures et appeler l'action `activate` depuis sa notification serveur.

## Règles à connaître

- Prix et limites des plans : `PLANS` dans `core/schema.ts`. Le code promo est `PROMO_CODE`.
- Un service passe de brouillon à « en attente », puis publié ou à corriger. Changer le texte ou les photos d'un service publié le renvoie en validation ; changer le prix, non.
- Numéros affichés dans le centre d'aide : `web/src/config.ts`.
