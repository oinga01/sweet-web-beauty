// French labels for support requests and returns in the admin.

export const SUPPORT_STATUS: Record<string, string> = {
  open: "À traiter",
  pending: "Répondu, en attente de la cliente",
  resolved: "Résolu",
  closed: "Clos",
};

export const SUPPORT_CATEGORY: Record<string, string> = {
  order: "Commande",
  delivery: "Livraison",
  product: "Produit",
  return: "Retour",
  payment: "Paiement",
  account: "Compte",
  complaint: "Réclamation",
  privacy: "Données personnelles",
  other: "Autre",
};

export const RETURN_STATUS: Record<string, string> = {
  requested: "Demandé",
  under_review: "En examen",
  approved: "Accepté",
  rejected: "Refusé",
  received: "Colis reçu",
  refunded: "Remboursé",
  closed: "Clos",
};

export const RETURN_REASON: Record<string, string> = {
  damaged: "Arrivé endommagé",
  wrong_item: "Mauvais article",
  not_as_described: "Différent de la description",
  skin_reaction: "Réaction cutanée",
  changed_mind: "Changement d'avis",
  other: "Autre",
};

/** Next statuses offered to the staff (the database enforces the same rule). */
export const RETURN_NEXT: Record<string, string[]> = {
  requested: ["under_review", "approved", "rejected"],
  under_review: ["approved", "rejected"],
  approved: ["received", "closed"],
  received: ["closed"],
  rejected: ["closed"],
  refunded: ["closed"],
  closed: [],
};
