# Architecture — Sweet Web Beauty

> Document vivant. Dernière mise à jour : 2026-11-19 (paiements, courriels, fournisseurs, support et retours, données personnelles, types de produits, préparation Render).

## 1. Vue d'ensemble

Sweet Web Beauty est une boutique multimarque en dropshipping (beauté d'abord, d'autres familles de produits ensuite), bilingue (FR/EN), pour deux marchés (Canada en CAD, États-Unis en USD). Sweet Web Beauty est le nom de la boutique, pas une marque de cosmétiques.

```
Navigateur (cliente / admin)
   │  HTTPS
   ▼
Next.js (App Router, React Server Components) ── Render (nouveau service séparé ; préparé, pas déployé)
   ├── proxy.ts : langue (fr/en), en-têtes de sécurité
   ├── Pages publiques (RSC) ──► services de domaine (src/lib/domain)
   ├── Server Actions (panier, marché, formulaires) ──► validation Zod ──► services
   ├── Route Handlers (/api/webhooks/stripe, /api/cron/emails, /api/health, PDF et exports admin…)
   │
   ├──► Supabase (PostgreSQL + Auth + Storage)
   │      RLS sur toutes les tables, fonctions SQL transactionnelles
   ├──► Stripe Checkout (page hébergée) via `PaymentGateway` ; aucune donnée de carte chez nous
   ├──► Resend (API HTTPS) via une file d'envoi en base (`email_outbox`)
   └──► Fournisseurs : bons de commande (PDF, courriel après validation) ; API plus tard via des adaptateurs
```

## 2. Choix techniques

| Domaine | Choix | Pourquoi |
|---|---|---|
| Framework | Next.js 16 (App Router), React 19, TypeScript strict | Rendu serveur (SEO, performance), Server Actions et Route Handlers dans un seul projet |
| UI | Tailwind CSS v4, composants de type shadcn/ui (Radix), Lucide | Accessibles, faciles à personnaliser, pas de dépendance à un thème fermé |
| i18n | next-intl, URL préfixées `/fr/…` et `/en/…` avec chemins traduits (`/fr/boutique`, `/en/shop`) | SEO bilingue, hreflang, conformité linguistique (Québec) |
| Validation | Zod partout aux frontières (formulaires, actions, webhooks, variables d'environnement) | Ne jamais faire confiance à une entrée |
| Base de données | Supabase PostgreSQL, migrations SQL versionnées dans `supabase/migrations` | Contraintes, transactions, RLS, sauvegardes gérées |
| Auth | Supabase Auth (email + mot de passe, réinitialisation, MFA TOTP pour l'admin) | MFA vérifiée **dans la base** : les politiques admin exigent `aal2` |
| Paiements | Stripe Checkout (SDK `stripe` 23.2.0) + webhooks signés, derrière `PaymentGateway` | Pas de données de carte chez nous (PCI SAQ A) |
| Emails | Resend (appel HTTPS), file `email_outbox` traitée par petits lots | Remplaçable, rejouable, jamais d'envoi massif |
| PDF | `pdf-lib` 1.17.1 (bons de commande) | Généré sur le serveur, sans service externe |
| Tests | Vitest (unitaires + base de données via PGlite), Playwright (bout en bout) | La base est testée réellement : migrations, RLS, transitions, idempotence |
| Hébergement | Render : nouveau service dans un espace de travail séparé (image Docker ou dépôt GitLab/Bitbucket), région Virginia ; Supabase Canada Central | Service indépendant ; voir [DEPLOYMENT.md](DEPLOYMENT.md) |

## 3. Organisation du code

```
src/
  app/[locale]/…        Pages (une route interne = un chemin traduit, voir src/i18n/routing.ts)
  app/api/…             Route Handlers (webhooks, suggestions de recherche)
  components/ui/        Composants de base (bouton, champ, badge…)
  components/…          Composants métier (produit, panier, en-tête…)
  i18n/                 Configuration next-intl
  lib/domain/           Règles métier PURES (aucun accès réseau) : prix, taxes, livraison,
                        adresses, statuts de commande, droit d'achat, promotions
  lib/catalog/          Accès au catalogue (interface + implémentation démo / Supabase)
  lib/env.ts            Lecture validée des variables d'environnement (serveur seulement)
  server/               Code serveur uniquement (actions, paramètres de la boutique)
messages/fr.json, en.json  Textes de l'interface
supabase/migrations/       Schéma SQL versionné
supabase/seed.sql          Données de démonstration (développement uniquement)
tests/unit, tests/db, tests/e2e
```

Règle : `src/lib/domain` ne dépend ni de Next.js, ni de Supabase, ni de Stripe. C'est ce qui permet de tester les calculs sans réseau et de changer de prestataire sans tout réécrire.

## 4. Marchés, devises et langues

- La **langue** est dans l'URL (`/fr`, `/en`). La **cliente choisit son marché** (Canada / États-Unis) ; il est mémorisé dans le cookie `swb_market`.
- Chaque variante possède un prix **indépendant** par marché (`product_prices`). Aucun prix n'est converti automatiquement.
- La devise du paiement est celle du marché. Si l'adresse de livraison n'est pas dans le pays du marché, le devis renvoie `MARKET_MISMATCH` : on demande explicitement à la cliente de changer de marché. La devise ne change jamais en silence.

## 5. Droit d'achat (« purchase gating »)

Un produit n'est achetable dans un marché que si **toutes** les conditions sont réunies (`src/lib/domain/purchasability.ts`, reproduites côté SQL) :

1. produit publié et non démonstratif ;
2. marque autorisée (autorisation de revente vérifiée) ou marque privée Sweet Web Beauty ;
3. statut de conformité interne `approved` pour ce marché (`product_market_approvals`) ;
4. prix défini pour ce marché ;
5. variante disponible et fournisseur actif qui dessert ce pays ;
6. boutique ouverte : `store_settings.sales_enabled = true` **et** paiements configurés (`PAYMENTS_MODE`).

En développement, les produits de démonstration peuvent être ajoutés au panier pour tester l'interface, mais le paiement reste impossible.

## 6. Calcul du prix : le serveur décide

Le panier du navigateur ne contient que `{ variantId, quantity }`. Le serveur (`buildQuote`) relit les produits, vérifie le droit d'achat, recalcule sous-total, promotion, livraison et taxes. Lors du paiement, la commande est créée **côté serveur** avec ces montants figés, puis la session de paiement est créée avec le total de la commande. Un montant envoyé par le navigateur n'est jamais utilisé.

## 7. Paiement et webhooks (mode test)

```
Panier ─► action serveur startCheckout
           1. buildQuote (recalcul complet) + promotion revérifiée
           2. create_checkout_order : commande « pending » + copies figées, idempotente
              (même tentative = même commande, jamais de doublon)
           3. session Stripe Checkout (clé d'idempotence, montants du serveur, carte uniquement)
Cliente paie chez Stripe ─► /paiement/confirmation
           la session est relue chez Stripe avec la clé secrète (le navigateur ne peut pas la falsifier)
Stripe ─► POST /api/webhooks/stripe
           1. signature vérifiée sur le corps brut (STRIPE_WEBHOOK_SECRET)
           2. évènement enregistré une seule fois (payment_events)
           3. mark_order_paid : verrou, montant, devise et mode (test/réel) comparés à la commande ;
              second paiement d'une même commande signalé (duplicate_payment), jamais compté deux fois
           4. courriels de confirmation et alerte admin mis en file
```

Remboursements : `request_refund` (plafond = payé − déjà remboursé, clé d'idempotence, sous verrou) → appel Stripe → `apply_refund_result`. Litiges : `upsert_dispute`. Annulation : `cancel_order`. Toutes ces fonctions sont réservées au serveur ou à un admin avec double authentification, et journalisées.

Couche d'abstraction : `PaymentGateway` (`src/server/payments/gateway.ts`) ; la logique (`flows.ts`) est testée avec un faux prestataire. Changer de prestataire revient à écrire un autre adaptateur.

## 8. Commandes et statuts

Trois statuts indépendants, chacun avec une machine à états (TypeScript `src/lib/domain/order-status.ts` + trigger SQL `enforce_order_status_rules`) :

- **Paiement** : `pending → paid | failed`, `failed → pending | paid`, `paid → partially_refunded | refunded`, `partially_refunded → refunded`.
- **Approvisionnement** : `not_started → awaiting_supplier | ordered | supplier_issue`, `awaiting_supplier → ordered | supplier_issue`, `ordered → confirmed | supplier_issue`, `confirmed → supplier_issue`, `supplier_issue → awaiting_supplier | ordered | confirmed`. Impossible tant que la commande n'est pas payée.
- **Livraison** : `not_shipped → preparing | shipped`, `preparing → shipped`, `shipped → in_transit | delivered | delivery_exception`, `in_transit → delivered | delivery_exception`, `delivery_exception → in_transit | delivered`. Impossible tant que la commande n'est pas payée.

Chaque changement est historisé (`order_status_history`) et audité (`audit_logs`).

## 9. Fournisseurs et dropshipping

- `suppliers` + `supplier_products` (coût, devise, délais, pays desservis).
- Bon de commande fournisseur : `supplier_purchase_orders` (+ lignes), mode `direct_to_customer` ou `via_merchant` (le fournisseur expédie chez vous, vous réexpédiez).
- Coût réel enregistré sur la commande fournisseur et la ligne de commande ⇒ marge estimée fiable.
- `generate_purchase_orders` : un bon par fournisseur pour une commande payée, coûts copiés, articles sans fournisseur signalés ; transitions contrôlées par trigger ; statut d'approvisionnement de la commande synchronisé.
- PDF du bon de commande ; envoi par courriel seulement si `SUPPLIER_EMAILS=on`, case d'autorisation cochée à chaque envoi, et destinataires restreints hors production.
- Problèmes de livraison (`delivery_issues`), marges par commande et par produit.
- Interface `SupplierConnector` prévue pour de futures API ; **aucune donnée personnelle n'est envoyée** à un fournisseur sans action explicite de l'admin.
- Réserve opérationnelle : le tableau de bord distingue « encaissé chez Stripe », « versé sur le compte bancaire » et « à payer aux fournisseurs ».

## 10. Sécurité (résumé — voir SECURITY.md)

- RLS activée sur **toutes** les tables ; privilèges minimaux par rôle (`anon`, `authenticated`).
- Admin = rôle `admin` dans `user_roles` **et** session MFA (`aal2`), vérifié par la fonction SQL `is_admin()`.
- Clé secrète Supabase et clés Stripe uniquement côté serveur (`server-only`), jamais préfixées `NEXT_PUBLIC_`.
- Fonctions sensibles réservées au serveur (`service_role`) : `create_checkout_order`, `mark_order_paid`, `apply_refund_result`, `create_support_request`, `create_privacy_request`… ; celles qu'un admin appelle (`request_refund`, `cancel_order`, `anonymize_customer`…) vérifient elles-mêmes la permission et la double authentification.
- Un test « barrière de sécurité » (`tests/db/security.test.ts`) échoue si une table n'a pas de RLS, si un visiteur peut lire une table hors du catalogue public ou écrire quoi que ce soit, ou si une fonction appelable n'a pas été passée en revue.
- Journal d'audit en insertion seule.

## 11. Courriels, support, retours et données personnelles

- **Courriels** : les évènements (commande payée, expédition, remboursement, annulation, retour, support, infolettre, alertes) insèrent une ligne dans `email_outbox` (clé de déduplication). Le serveur l'envoie par lots (`claim_email_batch`, verrou `SKIP LOCKED`, nouvelles tentatives espacées), juste après l'action ou via `/api/cron/emails`. Hors production, seules les adresses autorisées reçoivent un courriel. Modèles bilingues modifiables dans l'admin ; pied de page conforme LCAP / CAN-SPAM ; désinscription en un clic (RFC 8058) par lien signé.
- **Support et retours** : `create_support_request` (serveur), messages et notes internes, priorité automatique (réaction cutanée, réclamation, paiement = urgent) ; retours demandés par la cliente (`request_return` : commande à elle, expédiée, dans le délai et selon les règles du type de produit) ou enregistrés par l'admin ; transitions contrôlées ; remboursement lié qui clôt le retour.
- **Données personnelles** : demande publique vérifiée par lien signé ou par la session ; export JSON audité, correction, retrait du consentement, anonymisation (refusée si commande, retour ou litige en cours ; commandes conservées sans identité) ; journal ineffaçable `privacy_request_log`.

## 12. Environnements

| Environnement | APP_ENV | Données | Paiements |
|---|---|---|---|
| Local | `development` | démonstration | `disabled` ou `test` |
| Tests automatisés | `test` | démonstration | simulés |
| Préproduction (nouveau service Render privé + projet Supabase de préproduction) | `preview` | démonstration + tests | `test` uniquement |
| Production | `production` | réelles uniquement (démo interdite par le code) | `live` **seulement après votre autorisation écrite** |

Le code refuse une clé `sk_live_` hors `APP_ENV=production`, et une clé `sk_test_` en mode `live`.

## 13. Décisions d'architecture (journal)

| # | Décision | Statut |
|---|---|---|
| ADR-1 | Montants en **centimes entiers** (`bigint` en SQL, `number` entier en TS) | Adopté |
| ADR-2 | Prix CAD et USD saisis indépendamment, pas de conversion automatique | Adopté |
| ADR-3 | Copies figées (nom, SKU, prix, taxes, adresse) dans `orders` / `order_items` | Adopté |
| ADR-4 | Statut de conformité **interne** par produit et par marché ; jamais présenté comme une certification officielle | Adopté |
| ADR-5 | Panier invité dans le navigateur (identifiants + quantités seulement) ; synchronisation en base pour les comptes en Phase 4 | Adopté |
| ADR-6 | Slugs produits uniques (non traduits) ; préfixes de chemins traduits | Adopté, révisable |
| ADR-7 | CSP stricte par nonce reportée en Phase 9 ; CSP statique en attendant | Temporaire |
| ADR-8 | Taxes : moteur maison configurable ; Stripe Tax envisagé pour les États-Unis | À décider |
| ADR-9 | Élargissement à d'autres catégories par des **types de produits définis en base** (sections, caractéristiques, règles de retour), jamais par du code propre à une catégorie (voir §14) | Mis en œuvre (migration `20261119001000`) |
| ADR-10 | Hébergement : **Render**, **nouveau service** dans un **espace de travail séparé** (aucun service existant modifié) ; Vercel abandonné | Préparé (Dockerfile, render.yaml) ; non déployé ; source du code (image ou GitLab/Bitbucket) à décider |
| ADR-11 | Courriels par file en base (`email_outbox`), mode restreint hors production | Adopté |
| ADR-12 | Confirmation de paiement par relecture de la session chez Stripe **et** par webhook signé, les deux idempotents | Adopté |

## 14. Extensibilité : la beauté multi-marques d'abord, d'autres catégories ensuite

Objectif : démarrer avec des produits de beauté de différentes marques, puis ajouter d'autres catégories **sans reconstruire le site**.

### Déjà générique (aucun code à modifier)

- **Marques** illimitées, chacune avec son autorisation de revente (admin → Marques).
- **Catégories** et sous-catégories illimitées (2 niveaux), créées dans l'admin : le menu, les pages de catégorie, le plan du site, le filtre « catégorie », les promotions par catégorie et l'import CSV suivent automatiquement.
- **Noyau produit neutre** : nom et textes FR/EN, formats (SKU, poids, disponibilité), prix CAD/USD, photos, fournisseurs et coûts, approbation par pays, publication.
- Revue réglementaire activable **par catégorie** (`requires_special_review`).
- Commandes, paiements, taxes (par région), livraison (par poids), promotions et rapports ne dépendent pas du type de produit.

### Types de produits (mis en œuvre le 2026-11-19)

- Table `product_types` : Soin de la peau, Maquillage, Soins pour hommes, Produits capillaires, Parfums, Accessoires, Autre — et tout type ajouté dans l'admin. Chaque type choisit ses **sections** (profil de peau, INCI, mode d'emploi, précautions, contenance), son **profil réglementaire**, son **délai de retour** et la **règle d'hygiène** des produits ouverts.
- `attribute_definitions` (texte, nombre, oui/non, liste, liste multiple ; filtrable ou non) et `product_attribute_values` : section « Caractéristiques » de la fiche, **filtres de la boutique construits automatiquement** (`?attr_<clé>=…`), recherche dans les caractéristiques.
- Catégorie → type proposé aux nouveaux produits ; produit sans type → celui de sa catégorie, sinon « Soin de la peau » (trigger). Les produits existants sont « Soin de la peau » et gardent toutes leurs sections ; un type inconnu affiche toutes les sections.
- Filtres « type de peau » et « besoin » affichés seulement si la liste contient des produits avec un profil de peau ; sections vides masquées.
- Les types de référence existent aussi dans le code (`REFERENCE_PRODUCT_TYPES`) pour le catalogue de démonstration ; un test de base de données vérifie qu'ils restent identiques.

### Encore propre à la beauté

| Élément | Aujourd'hui | Cible |
|---|---|---|
| Unités de contenance | ml, g, fl oz, oz, unité | Liste extensible (cm, pièce…) |
| Taxes | Mêmes taux pour tous les produits d'une région | Classe fiscale par type si une famille a un traitement différent |
| Accueil et référencement | « Skincare » dans les textes traduits | Accueil et titre par défaut modifiables dans l'admin |
| Conformité détaillée | Profil réglementaire indicatif par type | Liste de vérification par profil (appareil électrique, textile…) |

### Règles pour tout nouveau développement

1. Aucune catégorie, marque ou liste d'attributs codée en dur : tout vient de la base et se gère dans l'admin.
2. Les règles qui dépendent du type de produit (retours, conformité, taxes, délais) sont rattachées à la catégorie ou au type de produit, en base.
3. Courriels, bons de commande, factures et rapports utilisent les données figées de la commande (nom, format, SKU), jamais des champs propres à la beauté.
4. Migration sans rupture : les produits existants prendront le type « Soin de la peau » ; les adresses (URL) ne changent pas.
