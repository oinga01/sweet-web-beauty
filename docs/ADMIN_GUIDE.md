# Guide d'administration — Sweet Web Beauty

> État au 2026-11-19 : l'administration complète fonctionne sur le projet de développement `swb-dev`. Les paiements (Stripe, mode test) et les courriels (Resend) sont programmés et testés avec des données fictives ; ils fonctionneront dès que les clés de test seront dans `.env.local` (voir [README](../README.md#environment-variables)). La boutique reste fermée aux ventes réelles.

## 1. Devenir administrateur (une seule fois)

1. Sur le site (`http://localhost:3000/fr/inscription` en local), créez votre compte **avec l'adresse de votre compte Supabase** : en développement, le service de courriel intégré à Supabase n'envoie qu'aux membres de l'organisation.
2. Confirmez votre adresse grâce au courriel reçu.
3. Donnez le rôle `admin` au compte (une fois), vous-même dans Supabase → *SQL Editor* (remplacez l'adresse) :

```sql
insert into public.user_roles (user_id, role_id)
select u.id, r.id
from auth.users u, public.roles r
where u.email = 'votre-email@exemple.com' and r.key = 'admin';
```

4. Ouvrez `/fr/admin` : le site vous demande d'activer la **double authentification** (Google Authenticator, Microsoft Authenticator, 1Password…). Scannez le code QR, saisissez le code à 6 chiffres.

Sans double authentification validée dans la session, la base de données refuse toute action d'administration, même avec le rôle `admin`.

### Se connecter ensuite
1. `/fr/connexion` : courriel et mot de passe.
2. `/fr/admin` : code à 6 chiffres de votre application.
3. Un compte sans rôle `admin` est redirigé vers « Accès refusé ».

## 2. Les écrans

| Écran | Adresse | Ce que vous y faites |
|---|---|---|
| Tableau de bord | `/fr/admin` | Ventes hors taxes, commandes, panier moyen, taxes perçues, remboursements, encaissé net, marge brute estimée — **séparément en CAD et en USD** ; commandes à passer au fournisseur et à expédier ; produits les plus vendus |
| **Catalogue** | | |
| Produits | `/fr/admin/produits` | Rechercher, filtrer, créer un produit (brouillon, avec son type), ouvrir sa fiche |
| Fiche produit | `/fr/admin/produits/…` | Textes FR/EN, INCI, catégories, types de peau ; **type et caractéristiques** ; formats (SKU, poids, disponibilité) **et prix CAD/USD** ; photos ; fournisseurs et coûts ; conformité par pays ; publier, archiver, supprimer |
| Prix | `/fr/admin/prix` | Modifier rapidement les prix de tous les formats |
| Catégories | `/fr/admin/categories` | Créer, ordonner, masquer des catégories (2 niveaux) ; revue réglementaire ; **type proposé aux nouveaux produits** |
| **Types de produits** | `/fr/admin/types-de-produits` | Soin de la peau, Maquillage, Soins pour hommes, Produits capillaires, Parfums, Accessoires, Autre… : sections de la fiche, caractéristiques (filtres de la boutique), délai de retour et règle d'hygiène |
| Marques | `/fr/admin/marques` | Ajouter une marque, indiquer l'autorisation de revente |
| **Ventes** | | |
| Commandes | `/fr/admin/commandes` | Filtrer (à commander, à expédier, paiement en attente, problème), rechercher par numéro ou courriel |
| Détail commande | `/fr/admin/commandes/…` | Articles et montants figés, **paiement et remboursements** (total ou partiel), annulation, **bons de commande fournisseurs**, expéditions et suivi, **problèmes de livraison**, retours, marge, historique, notes |
| Transactions | `/fr/admin/transactions` | Historique des paiements et remboursements Stripe (jamais de numéro de carte) |
| Bons de commande | `/fr/admin/bons-de-commande` | Commandes passées aux fournisseurs : brouillons, envoyés, confirmés, expédiés, problèmes |
| Marges | `/fr/admin/marges` | Marge brute estimée par produit, CAD et USD séparés |
| **Clientes** | | |
| Clientes | `/fr/admin/clientes` | Comptes et achats sans compte, total dépensé par devise, export CSV |
| Support | `/fr/admin/support` | Demandes des clientes ; les urgentes (réaction cutanée, réclamation, paiement) sont signalées par courriel |
| Retours | `/fr/admin/retours` | Accepter ou refuser, marquer reçu, rembourser |
| Données personnelles | `/fr/admin/donnees-personnelles` | Demandes d'accès, de copie, de correction, de suppression, de retrait du consentement ; délai légal de 30 jours (propriétaire seulement) |
| Marketing | `/fr/admin/marketing` | Promotions automatiques, codes de réduction, infolettre (liste, désinscription, export) |
| Courriels | `/fr/admin/courriels` | État des envois, renvoi d'un courriel en échec, textes des courriels modifiables |
| **Boutique** | | |
| Fournisseurs | `/fr/admin/fournisseurs` | Coordonnées, délais, pays livrés, conditions ; formats fournis et coût d'achat, fournisseur principal |
| Paramètres | `/fr/admin/parametres` | Identité de la boutique, logo, bandeau, maintenance, taxes, livraison, délai de retour, adresse des alertes |
| Import CSV | `/fr/admin/produits/import` | Importer ou mettre à jour des produits (colonne facultative `type_produit`) ; exporter le catalogue au même format |

## 3. Tâches courantes, pas à pas

**Ajouter un produit vendu en dropshipping**
1. *Fournisseurs* → « Ajouter un fournisseur » (coordonnées, devise, délais, pays livrés). Passez-le en **Actif** quand l'accord et les documents sont réunis.
2. *Produits* → « Nouveau produit » : nom, marque, catégorie et **type de produit** (ou *Import CSV* : les produits arrivent en brouillon).
3. Sur la fiche : textes, **caractéristiques du type**, formats et prix CAD/USD, photos, puis **Fournisseurs (dropshipping)** : chaque format avec son fournisseur et son **coût d'achat**.
4. **Conformité par pays** → « Approuvé » pour chaque pays, puis **Publier**.

**Ouvrir une nouvelle famille de produits (ex. bijoux, petits appareils)**
1. *Types de produits* → « Ajouter un type » : nom FR/EN, sections utiles (par exemple sans INCI ni profil de peau), délai de retour, règle d'hygiène.
2. Ajoutez ses caractéristiques : « Matière » (texte), « Taille » (liste), « Sans fil » (oui/non)… Cochez **Filtre dans la boutique** pour les listes utiles aux clientes.
3. *Catégories* → créez la catégorie et choisissez ce type comme « Type des nouveaux produits ».
4. Créez les produits : la fiche, les filtres et les règles de retour suivent le type, sans développement.

**Passer une commande au fournisseur**
1. *Commandes* → une commande **payée** → « Préparer les bons de commande » : un bon par fournisseur, avec les coûts enregistrés. Les articles sans fournisseur sont signalés.
2. Vérifiez le brouillon (quantités, adresse de livraison directe à la cliente) ; téléchargez le **PDF** si besoin.
3. Envoi : « Envoyer par courriel » (bloqué tant que `SUPPLIER_EMAILS=off`, et une case d'autorisation est exigée à chaque envoi) ou « Marquer comme envoyé » si vous l'avez transmis vous-même (portail, téléphone).
4. Saisissez ensuite le **numéro de suivi** : la cliente reçoit le courriel d'expédition. Un retard ou un colis perdu se consigne dans **Problèmes de livraison**.

**Rembourser** — *Commandes* → la commande → **Paiement** : montant total ou partiel, motif → « Rembourser maintenant ». Le site refuse de rembourser plus que le montant payé moins les remboursements déjà faits, et un double clic ne rembourse pas deux fois. Le statut passe à « remboursé » quand Stripe le confirme ; la cliente est prévenue par courriel.

**Traiter un retour** — *Retours* → la demande → acceptez ou refusez avec un message (la cliente est prévenue), marquez la réception, puis « Rembourser ce retour ». Les règles du type s'appliquent : délai de retour, et un produit d'hygiène **ouvert** n'est repris que s'il est endommagé, erroné, non conforme ou après une réaction.

**Répondre au support** — *Support* → la demande → réponse (envoyée par courriel) ou **note interne** (jamais visible par la cliente) ; changez la priorité ou le statut.

**Traiter une demande sur les données personnelles** — *Données personnelles* → la demande (identité déjà vérifiée par un lien signé ou par la connexion) : export JSON, correction du compte, retrait du consentement marketing, ou **anonymisation** (confirmation à taper). L'anonymisation est refusée tant qu'une commande, un retour ou un litige est en cours ; les commandes restent conservées sans identité (obligation fiscale de 6 ans). Chaque étape est consignée dans un journal ineffaçable.

**Créer un code de réduction** — *Marketing* → « Créer une promotion » : nom interne, code (ex. `BIENVENUE10`), type, pays, dates. Sans code, la promotion s'applique automatiquement.

**Modifier le texte d'un courriel** — *Courriels* → choisissez le modèle et la langue, modifiez le sujet, le titre ou le texte, puis « Enregistrer ». L'aperçu montre le résultat avec une commande fictive.

## 4. Règles à connaître

- **Publier ≠ vendre.** Un produit est achetable seulement s'il est publié, d'une marque autorisée (ou marque privée), **approuvé pour le pays**, avec un prix dans ce pays, disponible, avec un fournisseur actif, et si la boutique est ouverte. Les produits « démo » ne sont jamais achetables.
- **Supprimer** est définitif : préférez **Archiver**.
- **Prix** : une modification vaut pour les nouveaux paniers ; les commandes passées gardent leur prix. Le montant payé est toujours recalculé et vérifié par le serveur.
- **Statut de paiement** : jamais modifiable à la main. Seule la confirmation vérifiée de Stripe le change (« Vérifier le paiement auprès de Stripe » en cas de doute).
- **Statuts fournisseur, livraison et retour** : seules les étapes autorisées sont proposées ; la base refuse les autres et historise chaque changement.
- **Fournisseurs** : aucun bon de commande ne part sans votre clic, et l'envoi par courriel reste bloqué (`SUPPLIER_EMAILS=off`) jusqu'à votre décision. Ne transmettez que le nom et l'adresse de livraison nécessaires.
- **Types de produits** : le code d'un type ou d'une caractéristique et le genre de valeur ne changent plus après création ; « Soin de la peau » peut être renommé, pas supprimé. Changer le type d'un produit efface les caractéristiques de l'ancien type.
- **Courriels** : tant que la boutique n'est pas lancée, ils ne partent qu'aux adresses autorisées (`EMAIL_ALLOWED_RECIPIENTS`), par petits lots, jamais en masse.
- **Infolettre (LCAP / CASL)** : double confirmation par courriel ; n'écrivez qu'aux adresses « Inscrite ». Chaque consentement est conservé avec sa date, sa source et le texte exact accepté ; chaque courriel contient un lien de désinscription en un clic.
- **Ouverture des ventes** : volontairement absente de l'admin ; elle se fera avec vous. Le **mode maintenance** suspend les achats sans masquer la boutique.
- **Taxes** : ne cochez « Perçue » qu'après inscription auprès de l'administration fiscale ; faites valider les réglages par un comptable.
- **Données des clientes** : consultez et exportez seulement pour traiter les commandes et les demandes ; un export contient des données personnelles, à conserver en lieu sûr puis supprimer.

## 5. Comprendre les chiffres

- **Ventes hors taxes** : produits après réductions + livraison facturée.
- **Taxes perçues** : appartiennent à l'État, à reverser.
- **Encaissé net** : ce que les clientes ont payé, moins les remboursements.
- **Marge brute estimée** : ventes hors taxes − coûts fournisseurs saisis. Signalée comme incomplète tant qu'un coût manque. Les frais Stripe ne sont pas déduits.
- **Bénéfice net** : **pas** calculé par le site (frais de paiement, publicité, abonnements, comptable…).

## 6. Données de test (développement uniquement)

`swb-dev` contient :
- 12 produits de démonstration, jamais vendables ;
- 3 commandes de test (`@example.com`, `SWB-0001001` à `SWB-0001003`) ;
- 1 produit fictif **achetable avec les cartes de test Stripe** : « TEST — Produit fictif pour paiements de test », avec une marque et un fournisseur fictifs (`@example.com`, injoignable).

Pour rejouer les scripts (sans doublons), jamais en production :
- `npx supabase db query --remote --yes --file supabase/dev/test-orders.sql`
- `npx supabase db query --remote --yes --file supabase/dev/test-product.sql`

Avant toute préproduction publique, archive le produit de test (*Produits* → statut « Archivé »).

## 7. Bonnes pratiques

- Ne partagez jamais votre compte admin ; un compte par personne.
- Ne publiez jamais d'avis, de promotion ou de compteur inventés.
- Photos : uniquement des photos réelles du produit vendu, dont vous détenez les droits.

## 8. En secours : le Table Editor de Supabase

Supabase → *Table Editor* permet de corriger une donnée directement. Il agit avec les droits du propriétaire (les règles d'accès par utilisateur ne s'appliquent pas, mais les contraintes et automatismes de la base restent actifs). Une suppression y est définitive. À utiliser seulement si l'admin du site ne couvre pas le besoin.
