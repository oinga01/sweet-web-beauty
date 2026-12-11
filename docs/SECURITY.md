# Sécurité — Sweet Web Beauty

Dernière mise à jour : 2026-11-21.

## 1. Principes

1. **Le serveur décide.** Prix, taxes, droit d'achat, statuts et rôles sont toujours vérifiés côté serveur, et la base de données refait les vérifications critiques.
2. **Moindre privilège.** RLS active sur toutes les tables ; les rôles `anon` et `authenticated` ne reçoivent que les privilèges nécessaires ; chaque nouvelle fonction est explicitement retirée à `public`, `anon` et `authenticated` puis accordée à qui en a besoin.
3. **Défense en profondeur.** Validation Zod → contrôle applicatif → contraintes SQL → RLS → triggers.
4. **Fermé par défaut.** Ventes fermées, paiements en test, courriels restreints, envoi aux fournisseurs bloqué, données de démonstration interdites en production.

## 2. Contrôles en place

| Menace | Contrôle | Où |
|---|---|---|
| Accès aux données d'une autre cliente | RLS `user_id = auth.uid()` sur commandes, adresses, favoris, paniers, retours, demandes de support ; fonctions qui vérifient la propriété (`request_return`, `add_support_message`) ; réponse « introuvable » identique qu'une demande existe ou non | Migrations, `tests/db/support-returns.test.ts` |
| Notes internes du support vues par la cliente | Messages `internal` exclus par la RLS côté cliente | `20261119000700` + tests |
| Accès à l'administration | Rôle **et** session MFA `aal2` exigés par `has_permission()` ; données personnelles réservées au propriétaire (`privacy.manage`) | SQL + vérification serveur |
| Élévation de privilèges | Aucune écriture sur `user_roles` depuis l'API ; attribution du rôle admin par SQL uniquement | Migrations |
| Montant falsifié | Le navigateur n'envoie que des identifiants et quantités ; la commande est créée par le serveur ; `mark_order_paid` compare montant, devise et mode (test/réel) à la commande | `order-draft.ts`, `create_checkout_order`, `mark_order_paid` |
| Double paiement / double traitement | Commande idempotente par tentative (`checkout_reference`) ; clés d'idempotence Stripe ; évènements Stripe enregistrés une seule fois ; second paiement d'une même commande signalé, jamais compté deux fois | SQL + `tests/db/checkout-payments.test.ts` |
| Double remboursement | Clé d'idempotence unique + plafond = payé − déjà remboursé, sous verrou | `request_refund` + tests |
| Montant ou devise convertis par Stripe | *Adaptive Pricing* désactivé dans chaque session Checkout : la cliente paie exactement le montant et la devise affichés (CAD ou USD) | `stripe-gateway.ts` |
| Clé affichée pendant les essais locaux | `npm run stripe:listen` lit la clé de test dans `.env.local`, refuse toute clé non `sk_test_`/`rk_test_` ainsi que `APP_ENV=production` et `PAYMENTS_MODE=live`, enregistre le secret du webhook sans l'afficher et masque les clés dans tout ce qu'il imprime | `scripts/stripe-listen.mts` + tests |
| Produit de test vendu par erreur | Le produit « TEST » fictif n'est créé que si la boutique est fermée (`sales_enabled = false`) ; son fournisseur fictif utilise une adresse `example.com` ; à archiver avant toute préproduction publique | `supabase/dev/test-product.sql` + tests |
| Courriels envoyés par les tests automatiques | Le serveur des tests E2E est lancé avec `EMAIL_MODE=off`, `SUPPLIER_EMAILS=off` et `TEST_CHECKOUT=off`, quelle que soit la configuration locale | `playwright.config.ts` |
| Faux webhook | Signature Stripe vérifiée sur le corps brut ; requête non signée refusée (400) | `src/app/api/webhooks/stripe` + tests unitaires et E2E |
| Fausse confirmation de paiement | La page de confirmation relit la session chez Stripe avec la clé secrète ; un identifiant inventé affiche « Paiement introuvable » | `confirmation.ts` + E2E |
| Données bancaires | Page de paiement hébergée par Stripe : aucun numéro de carte ne passe par le site ni n'est stocké | Architecture (PCI SAQ A) |
| Paiement réel accidentel | `PAYMENTS_MODE=live` refusé hors `APP_ENV=production` ; clé `sk_live_` refusée en test ; ventes fermées (`sales_enabled = false`) | `env-schema.ts` + tests |
| Envoi massif ou à de vraies clientes avant le lancement | Mode `restricted` forcé hors production : seules les adresses autorisées reçoivent un courriel ; lots plafonnés par heure | `queue.ts` + tests |
| Inscription d'un tiers à l'infolettre | Double confirmation par lien signé (HMAC) ; un seul courriel de confirmation par jour et par adresse ; preuve de consentement conservée ; désinscription en un clic (RFC 8058) | `subscribe_newsletter`, `links.ts` |
| Liens falsifiés (infolettre, demandes de données) | Signature HMAC par usage (`LINK_SIGNING_SECRET`), comparaison à temps constant | `src/server/email/links.ts` |
| Tâche planifiée appelée par un tiers | `/api/cron/emails` exige `Authorization: Bearer <CRON_SECRET>` (≥ 32 caractères) | Route + E2E |
| Commande réelle envoyée à un fournisseur par erreur | Aucun envoi sans clic ; `SUPPLIER_EMAILS=off` par défaut ; case d'autorisation à chaque envoi ; destinataires restreints hors production | `admin-purchase-orders.ts` |
| Demande de données au nom d'une autre personne | Identité vérifiée par la session ou par un lien signé envoyé à l'adresse concernée avant tout traitement | `create_privacy_request`, `verify_privacy_request` |
| Suppression illégale ou destructrice | Anonymisation refusée si commande, retour ou litige en cours ; commandes conservées sans identité (obligation fiscale) ; journal de traitement ineffaçable ; export audité | `anonymize_customer`, `privacy_request_log` |
| Catalogue modifié par un tiers | Types de produits et caractéristiques : lecture publique, écriture `catalog.manage` + MFA ; valeurs visibles seulement pour les produits publiés ; codes non modifiables ; type par défaut non supprimable | `20261119001000` + `tests/db/product-types.test.ts` |
| XSS | Échappement React, pas de HTML libre ; courriels : échappement HTML et liens filtrés (`safeUrl`) ; JSON-LD échappé ; CSP | Code + `next.config.ts` |
| CSRF | Server Actions : vérification d'origine intégrée à Next.js ; cookies `SameSite=Lax` ; webhooks signés | Next.js |
| Injection SQL | Requêtes paramétrées (client Supabase), fonctions SQL avec `search_path` vide | Migrations |
| Abus de formulaires / connexion | Limitation de débit (mémoire, suffisante sur un serveur unique) ; protections Supabase Auth | `src/server/rate-limit.ts` |
| Fuite de secrets | Clés serveur jamais préfixées `NEXT_PUBLIC_` ; module `server-only` ; `.env*` ignorés par Git et exclus de l'image Docker (`.dockerignore`) ; recherche de secrets avant chaque commit | `env.ts`, `.gitignore`, `.dockerignore` |
| Traçabilité | `audit_logs` en insertion seule (paiements, remboursements, exports, actions sensibles) | SQL |
| Fuite des données clientes par export | Exports réservés à l'admin MFA (403 avant toute lecture) ; cellules `= + - @` neutralisées | `src/app/api/admin/export`, `csv.ts` |
| Codes promo devinés ou listés | Table `promotions` privée ; la boutique ne reçoit que les promotions automatiques et celle dont le code exact est saisi | SQL + tests |
| Fichiers téléversés | Buckets en écriture réservée à l'admin MFA ; types d'images limités, SVG refusé pour le logo | Migrations stockage |

### Barrière de sécurité automatique

`tests/db/security.test.ts` échoue si : une table n'a pas de RLS ; un visiteur peut lire une table hors du catalogue public ou écrire quoi que ce soit ; une fonction appelable par les visiteurs ou les clientes n'est pas dans la liste revue ; une permission d'administration ne demande pas la double authentification. Elle a déjà détecté (et fait corriger) trois fonctions utilitaires exposées.

### Conseiller Supabase sur `swb-dev` (relancé le 21 novembre 2026)

- **0 erreur.**
- Fonctions `SECURITY DEFINER` appelables par les visiteurs (3) : `get_popular_product_ids`, `get_storefront_promotions`, `get_variant_sourcing` — lecture publique contrôlée, voulue. Revérifié : elles ne renvoient ni identité de fournisseur, ni coût, ni donnée personnelle (identifiants de produits publiés, « livré au Canada / aux États-Unis » et délais, promotion seulement si son code exact est saisi).
- Fonctions `SECURITY DEFINER` appelables par les comptes connectés (17) : chacune vérifie elle-même la propriété ou la permission avec double authentification (testé ; définitions relues le 21 novembre).
- Plusieurs politiques permissives sur une même table (16) : impact de performance seulement ; consolidation à faire.
- Protection contre les mots de passe divulgués : offre Pro de Supabase, à activer avant le lancement.

### Vérifications réelles des 20 et 21 novembre 2026 (Stripe en mode test, `swb-dev`)

- Webhooks : sans signature ou avec une signature inventée → 400 ; évènements renvoyés par Stripe (paiement, remboursements) → aucun doublon (un paiement, un remboursement, une ligne d'audit par changement).
- Remboursements : total et partiel acceptés ; montant supérieur au reste refusé avant tout appel à Stripe ; nouvelle clé d'idempotence à chaque formulaire.
- Droits, lus à travers l'API comme le ferait le navigateur : cliente connectée → 0 commande, paiement, remboursement, ligne d'audit, fournisseur ou courriel ; administratrice **sans** code MFA → rien non plus ; avec MFA → tout.
- Visiteur anonyme : administration → page de connexion ; PDF de bon de commande → 403 ; tâche des courriels sans secret ou avec un faux secret → 401.
- Envoi d'un bon de commande au fournisseur refusé tant que `SUPPLIER_EMAILS=off`, même avec l'autorisation cochée.
- Aucun secret dans les fichiers suivis ni dans l'historique Git ; `npm audit --omit=dev` : 0 vulnérabilité.
- Courriels (Resend, mode restreint) : seules les adresses autorisées ont reçu un courriel (11 envois de test, 0 échec) ; tâche planifiée exécutée avec le secret, refusée sans ; infolettre confirmée et désinscrite par liens signés ; désinscription en un clic refusée avec une signature falsifiée (400).
- Webhook Stripe refusé (400) après une reconnexion du relais local qui avait changé le secret : la commande était quand même réglée par la page de confirmation. Le relais enregistre désormais le nouveau secret (valeur jamais affichée) ; l'évènement renvoyé a ensuite été accepté une seule fois.

## 3. En-têtes HTTP

`Strict-Transport-Security` (HTTPS), `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `X-Frame-Options: DENY`. `robots.txt` bloque l'indexation hors production.

Limite connue : la CSP autorise `'unsafe-inline'` pour les scripts (nécessaire à Next.js sans nonce). Passage à une CSP par nonce à faire.

## 4. Gestion des secrets

- Développement : `.env.local` (jamais commité, jamais copié dans une image Docker). `npm run check:env` vérifie la configuration sans afficher les valeurs.
- Préproduction / production : variables d'environnement du service Render (secrets saisis dans le tableau de bord, jamais dans `render.yaml`). Seules les valeurs publiques `NEXT_PUBLIC_…` entrent dans l'image Docker.
- Rotation : en cas de doute, régénérer la clé chez le fournisseur (Stripe, Supabase, Resend) puis mettre à jour Render. Changer `LINK_SIGNING_SECRET` invalide les liens de confirmation déjà envoyés.
- Ne jamais coller une clé dans un ticket, un courriel ou une conversation.

## 5. Comptes administrateurs

1. Créer le compte via la page d'inscription.
2. Activer la MFA (application d'authentification TOTP).
3. Attribuer le rôle `admin` via l'éditeur SQL Supabase (voir ADMIN_GUIDE.md).
4. Sans MFA validée dans la session (`aal2`), la base refuse toute opération d'administration.

## 6. Conservation des données

- Commandes, paiements, remboursements : 6 ans (obligations fiscales), anonymisables sur demande sans perdre les montants.
- Preuves de consentement (infolettre) : conservées tant que nécessaire pour prouver le consentement.
- **À faire avant le lancement** : purge planifiée de `email_outbox` (contenu des courriels envoyés) et politique de conservation de `audit_logs` (contient des instantanés de données personnelles).

## 7. Sauvegardes et restauration

- Supabase : sauvegardes quotidiennes avec le plan Pro (7 jours) ; la restauration à un instant donné est une option payante.
- Export mensuel `pg_dump` chiffré, conservé hors Supabase.
- **Test de restauration** obligatoire avant le lancement, puis chaque trimestre.

## 8. Risques résiduels et améliorations prévues

| Sujet | État | Action |
|---|---|---|
| Paiements et courriels réels | Testés pour de vrai les 20 et 21 novembre : Stripe en mode test (paiements, refus, remboursements, webhooks) et Resend en mode restreint (adresses de test) ; jamais en mode réel | Refaire ces essais en préproduction, puis une seule fois en réel avec ton autorisation écrite |
| Clés à privilèges complets | La clé Stripe de test locale est une clé secrète complète | Clé restreinte (`rk_…`) en préproduction et production ([DEPLOYMENT.md §3](DEPLOYMENT.md)) |
| Écrans d'administration | Couverts par les tests de base de données, de droits et de forme des requêtes ; pas de test E2E connecté (MFA) | Instance Supabase locale pour les E2E admin |
| CSP | `'unsafe-inline'` pour les scripts | CSP par nonce |
| Limitation de débit | En mémoire (un seul serveur) | Distribuée si plusieurs instances |
| Conservation | `email_outbox` et `audit_logs` sans purge | Tâche planifiée + durée documentée |
| Hébergement aux États-Unis | Render n'a pas de région canadienne | Politique de confidentialité + évaluation (Loi 25) |
| Mots de passe divulgués | Option Supabase Pro | À activer avant le lancement |

## 9. Incident de sécurité

1. Contenir : révoquer les clés, fermer les ventes (`sales_enabled = false`) ou activer la maintenance, forcer la déconnexion.
2. Évaluer : quelles données, combien de personnes, depuis quand (`audit_logs`).
3. Notifier si requis : Commissariat à la protection de la vie privée (LPRPDE : « risque réel de préjudice grave »), Commission d'accès à l'information du Québec (Loi 25), personnes concernées, États américains selon leurs lois.
4. Consigner tout incident dans un registre (conservé au moins 24 mois).
5. Corriger, puis documenter les leçons apprises.

### Registre des incidents

| Date | Incident | Données touchées | Mesures |
|---|---|---|---|
| 2026-11-21 | L'envoi de l'image de préproduction vers Docker Hub a **créé** le dépôt d'images en **public** : le dépôt n'existait pas encore, et Docker Hub crée un dépôt inconnu avec la visibilité par défaut (publique). Exposé quelques minutes (créé à 15 h 32, heure de l'Est), puis passé en privé par la propriétaire. | Aucune donnée personnelle, aucun secret : code compilé du site et deux valeurs publiques de Supabase (déjà visibles dans la page web). Système de fichiers de l'image vérifié avant l'envoi ; 0 téléchargement au moment du constat. | Dépôt passé en privé ; vérifié sans connexion : fiche 404, téléchargement refusé (401). Rien à révoquer. Règle ajoutée (DEPLOYMENT.md §5) : dépôt créé en privé et vérifié dans l'interface **avant** tout envoi, contrôle anonyme **juste après** chaque envoi. Notification aux autorités : non requise (aucun renseignement personnel). |

## 10. Signaler une vulnérabilité

Écrire à l'adresse « Contact sécurité » définie dans *Administration → Paramètres*.
