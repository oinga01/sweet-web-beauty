# Guide fournisseurs — Sweet Web Beauty

> Les écrans décrits ici arrivent en Phase 6. Ce guide décrit le fonctionnement prévu ; il sera complété avec des captures d'écran.

## 1. Choisir un fournisseur

Avant d'ajouter un fournisseur, obtenir par écrit :

1. Raison sociale, adresse, pays, contact (email, téléphone), site web.
2. **Autorisation de revente** des marques proposées (ou preuve de marque privée).
3. Catalogue avec coûts, devise de facturation, quantités minimales.
4. Délais de **traitement** (préparation) et de **livraison** par pays.
5. Pays desservis (Canada, États-Unis, provinces exclues…).
6. Conditions de retour et de remboursement **pour vous** (produit abîmé, perdu, erreur).
7. Documents de conformité par produit (INCI, étiquettes, dossier de sécurité, notification Santé Canada / listing MoCRA s'il y a lieu).
8. Méthode de commande : email, portail web ou API.
9. Possibilité d'expédier en marque blanche (sans facture ni publicité du fournisseur dans le colis).
10. Qui paie les droits et taxes si le colis traverse une frontière.

## 2. Ajouter un fournisseur (Admin → Fournisseurs → Nouveau)

Remplir toutes les informations ci-dessus. Laisser le statut **Inactif** tant que les documents ne sont pas vérifiés : un fournisseur inactif rend ses produits non achetables.

## 3. Associer des produits

Admin → Produits → (produit) → Fournisseurs : choisir le fournisseur, saisir le SKU fournisseur, le coût unitaire et sa devise, puis cocher « fournisseur principal ».

## 4. Traiter une commande payée (approvisionnement manuel)

1. Notification « Nouvelle commande payée » (email + tableau de bord).
2. Ouvrir la commande : articles, fournisseur suggéré, coût prévu.
3. « Générer le bon de commande » : un bon par fournisseur.
4. Choisir le mode : **Direct cliente** (le fournisseur expédie à la cliente) ou **Via moi** (le fournisseur vous expédie, vous réexpédiez).
5. Transmettre le bon (email/portail). Les données de la cliente ne sont transmises qu'à ce moment, et seulement l'adresse de livraison nécessaire.
6. Payer le fournisseur, puis enregistrer le **coût réel** et la référence fournisseur.
7. Statut → « Commandé », puis « Confirmé » quand le fournisseur confirme.
8. Ajouter le numéro de suivi : la cliente est notifiée.
9. En cas de problème (rupture, retard) : statut « Problème fournisseur », puis contacter la cliente.

## 5. Trésorerie

Le paiement de la cliente peut prendre plusieurs jours avant d'arriver sur votre compte bancaire (délai de versement Stripe, éventuelle réserve). Prévoyez une **réserve** pour payer les fournisseurs en attendant. Le tableau de bord distinguera : encaissé, versé, à payer aux fournisseurs.

## 6. Automatisation future

Une API fournisseur ne sera branchée qu'après : documentation officielle de l'API, contrat, tests en préproduction, et activation explicite. Aucune intégration n'est simulée.
