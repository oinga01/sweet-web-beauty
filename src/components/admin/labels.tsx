import { cn } from "@/lib/utils";

// French labels and colour tones for every status shown in the admin area.

type Tone = "ok" | "warn" | "bad" | "info" | "muted";

const LABELS = {
  publication: { draft: ["Brouillon", "muted"], published: ["Publié", "ok"], archived: ["Archivé", "muted"] },
  payment: {
    pending: ["Paiement en attente", "warn"],
    paid: ["Payé", "ok"],
    failed: ["Paiement échoué", "bad"],
    partially_refunded: ["Partiellement remboursé", "info"],
    refunded: ["Remboursé", "muted"],
  },
  procurement: {
    not_started: ["Non commencé", "warn"],
    awaiting_supplier: ["En attente fournisseur", "warn"],
    ordered: ["Commandé", "info"],
    confirmed: ["Confirmé", "ok"],
    supplier_issue: ["Problème fournisseur", "bad"],
  },
  fulfillment: {
    not_shipped: ["Non expédié", "warn"],
    preparing: ["En préparation", "info"],
    shipped: ["Expédié", "info"],
    in_transit: ["En transit", "info"],
    delivered: ["Livré", "ok"],
    delivery_exception: ["Exception de livraison", "bad"],
  },
  compliance: {
    not_verified: ["Non vérifié", "muted"],
    documents_requested: ["Documents demandés", "warn"],
    in_review: ["En vérification", "info"],
    approved: ["Approuvé", "ok"],
    blocked: ["Bloqué", "bad"],
  },
  availability: {
    available: ["Disponible", "ok"],
    preorder: ["Précommande", "info"],
    out_of_stock: ["Rupture", "warn"],
    discontinued: ["Arrêté", "muted"],
  },
  supplier: { active: ["Actif", "ok"], inactive: ["Inactif", "muted"] },
  subscription: {
    pending: ["À confirmer", "warn"],
    subscribed: ["Inscrite", "ok"],
    unsubscribed: ["Désinscrite", "muted"],
  },
  promotion: {
    running: ["En cours", "ok"],
    scheduled: ["Programmée", "info"],
    ended: ["Terminée", "muted"],
    disabled: ["Désactivée", "muted"],
    exhausted: ["Épuisée", "warn"],
  },
  brand: {
    private_label: ["Marque privée", "ok"],
    unverified: ["Non vérifiée", "warn"],
    pending: ["Vérification en cours", "info"],
    authorized: ["Revente autorisée", "ok"],
    refused: ["Refusée", "bad"],
  },
} as const satisfies Record<string, Record<string, readonly [string, Tone]>>;

export type LabelKind = keyof typeof LABELS;

export function labelOf(kind: LabelKind, value: string): string {
  return (LABELS[kind] as Record<string, readonly [string, Tone]>)[value]?.[0] ?? value;
}

export const PO_STATUS: Record<string, string> = {
  draft: "Brouillon (non envoyé)",
  sent: "Envoyé au fournisseur",
  confirmed: "Confirmé par le fournisseur",
  shipped: "Expédié",
  problem: "Problème",
  cancelled: "Annulé",
};

/**
 * A status in the order history. Purchase order changes are recorded under
 * "procurement" with the purchase order's own statuses (draft, sent, shipped…).
 */
export function historyStatusLabel(kind: string, value: string): string {
  const own = kind in LABELS ? (LABELS[kind as LabelKind] as Record<string, readonly [string, Tone]>)[value]?.[0] : undefined;
  return own ?? (kind === "procurement" ? PO_STATUS[value] : undefined) ?? value;
}

/** The database writes purchase order changes as « Bon de commande PO-… : draft → sent ». */
export function historyNote(note: string): string {
  return note.replace(
    /^(Bon de commande \S+ : )([a-z_]+) → ([a-z_]+)$/,
    (_match, prefix: string, from: string, to: string) => `${prefix}${PO_STATUS[from] ?? from} → ${PO_STATUS[to] ?? to}`,
  );
}

export function optionsOf(kind: LabelKind): { value: string; label: string }[] {
  return Object.entries(LABELS[kind]).map(([value, [label]]) => ({ value, label }));
}

const TONES: Record<Tone, string> = {
  ok: "bg-emerald-50 text-emerald-900 ring-emerald-200",
  warn: "bg-amber-50 text-amber-900 ring-amber-200",
  bad: "bg-red-50 text-red-900 ring-red-200",
  info: "bg-sky-50 text-sky-900 ring-sky-200",
  muted: "bg-muted text-muted-foreground ring-border",
};

export function StatusBadge({ kind, value, className }: { kind: LabelKind; value: string; className?: string }) {
  const tone = (LABELS[kind] as Record<string, readonly [string, Tone]>)[value]?.[1] ?? "muted";
  return (
    <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ring-1", TONES[tone], className)}>
      {labelOf(kind, value)}
    </span>
  );
}

export const SKIN_TYPE_LABELS: Record<string, string> = {
  dry: "Peau sèche",
  oily: "Peau grasse",
  combination: "Peau mixte",
  sensitive: "Peau sensible",
  normal: "Peau normale",
  all: "Tous types",
};

export const CONCERN_LABELS: Record<string, string> = {
  hydration: "Hydratation",
  radiance: "Éclat",
  cleansing: "Nettoyage",
  exfoliation: "Exfoliation",
  nourishment: "Nutrition",
  comfort: "Confort",
  eye_area: "Contour des yeux",
  body_care: "Soin du corps",
};

/** Cents → "34,00" for price inputs. */
export function centsToInput(cents: number | null | undefined): string {
  return cents === null || cents === undefined ? "" : (cents / 100).toFixed(2).replace(".", ",");
}

const dateTime = new Intl.DateTimeFormat("fr-CA", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Toronto" });
const dateOnly = new Intl.DateTimeFormat("fr-CA", { dateStyle: "medium", timeZone: "America/Toronto" });

export function formatDateTime(value: string): string {
  return dateTime.format(new Date(value));
}

export function formatDate(value: string): string {
  return dateOnly.format(new Date(value));
}
