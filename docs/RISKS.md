# Registre des risques — Sweet Web Beauty

Échelle : Probabilité (P) et Impact (I) de 1 (faible) à 3 (élevé). Ce registre n'est pas un avis juridique ni fiscal.

| # | Risque | P | I | Mesures prévues | Responsable |
|---|---|---|---|---|---|
| R1 | **Revente non autorisée de marques existantes** (contrefaçon, marché gris, retrait de compte de paiement) | 3 | 3 | Statut d'autorisation par marque ; produit non achetable sans autorisation vérifiée ; conserver contrats/factures | Vous |
| R2 | **Produits non conformes** (ingrédients interdits/restreints, étiquetage non bilingue, absence de notification Santé Canada, obligations MoCRA) | 2 | 3 | Statut de conformité par produit et par marché, bloquant ; checklist COMPLIANCE_CHECKLIST.md ; fiches de données du fournisseur | Vous + fournisseur |
| R3 | **Produits relevant d'une autre catégorie réglementaire** (écrans solaires, anti-acné = médicaments/PSN au Canada, médicaments en vente libre aux États-Unis) | 2 | 3 | Catégories « à revue spéciale » ; approbation bloquée sans revue documentée | Vous |
| R4 | **Allégations santé ou effets non démontrés** dans les fiches produits | 3 | 2 | Vocabulaire cosmétique uniquement ; relecture avant publication ; aucun « résultat » inventé | Vous |
| R5 | **Refus ou réserve du prestataire de paiement** (dropshipping jugé à risque, fonds retenus) | 2 | 3 | Dossier d'activité clair, politiques publiées, suivi des délais ; prévoir une trésorerie pour payer les fournisseurs avant le versement Stripe | Vous |
| R6 | **Décalage de trésorerie** : la cliente paie, mais le versement Stripe arrive après qu'il faut payer le fournisseur | 3 | 2 | Tableau de bord « encaissé / versé / à payer » ; réserve opérationnelle | Vous |
| R7 | **Fournisseur défaillant** (rupture, retard, colis perdu, qualité) | 3 | 2 | Plusieurs fournisseurs par produit, statut « problème fournisseur », délais affichés seulement s'ils sont fiables | Vous |
| R8 | **Délais et frais transfrontaliers** (douanes, droits, tarifs douaniers changeants, fin du seuil « de minimis » américain de 800 $ depuis août 2025) | 3 | 2 | Afficher qui paie droits et taxes ; préférer des fournisseurs situés dans le pays de la cliente ; vérifier les règles à jour avant lancement | Vous + transitaire |
| R9 | **Erreurs de taxes** (TPS/TVH/TVQ/TVP, nexus américain) | 2 | 3 | Règles configurables, désactivées par défaut ; validation par un comptable ; Stripe Tax envisagé | Comptable |
| R10 | **Rétrofacturations et fraude** | 2 | 2 | Stripe Radar, gestion des litiges, preuves d'expédition et de suivi conservées | Vous |
| R11 | **Faille de sécurité / fuite de données personnelles** | 1 | 3 | RLS, MFA admin, audit, secrets côté serveur, tests de permissions, procédure d'incident (SECURITY.md) | Équipe technique |
| R12 | **Conformité vie privée et marketing** (LPRPDE, Loi 25 au Québec, LCAP/CASL, CAN-SPAM, lois d'États) | 2 | 2 | Consentement explicite non pré-coché, preuve de consentement, désabonnement, pas de traceurs sans consentement | Vous |
| R13 | **Faux avis, fausses promotions, prix de référence trompeurs** (Loi sur la concurrence, règle FTC sur les avis de 2024) | 1 | 3 | Le code n'affiche que des avis d'achats vérifiés et des promotions réelles datées ; aucun « prix barré » libre | Vous |
| R14 | **Nom commercial / marque déjà enregistré** par un tiers | 2 | 2 | Recherche CIPO (Canada) et USPTO (É.-U.) avant d'investir dans le logo et le domaine | Vous |
| R15 | **Politique de retour inadaptée** (hygiène des cosmétiques vs droits impératifs des consommateurs, garantie légale au Québec) | 2 | 2 | Politique par marché, revue juridique, exceptions d'hygiène sans supprimer les droits légaux | Juriste |
| R16 | **Lancement prématuré** (site public qui encaisse avant d'être prêt) | 2 | 3 | Ventes fermées par défaut (`sales_enabled = false`, `PAYMENTS_MODE=disabled`) ; checklist de lancement | Vous + équipe |
| R17 | **Dépendance aux services** (Vercel, Supabase, Stripe, Resend) | 1 | 2 | Couches d'abstraction, sauvegardes, export régulier | Équipe technique |
| R18 | **Projet dans un dossier synchronisé OneDrive** (verrous de fichiers, conflits) | 2 | 1 | Projet placé hors du dossier synchronisé ; code sauvegardé via Git distant | Vous |

## Points ouverts à trancher

Voir la section « Current Limitations » du [README](../README.md).
