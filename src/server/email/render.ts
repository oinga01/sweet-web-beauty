import { formatMoney } from "@/lib/domain/money";
import { COPY, LABELS, type EmailLocale, type EmailTemplate, type TemplateCopy } from "./copy";

// Pure rendering of every email: HTML (table layout, inline styles, readable by
// all mail apps) and plain text. Every dynamic value is escaped.

export interface StoreIdentity {
  name: string;
  legalName: string | null;
  address: string | null;
  supportEmail: string | null;
  logoUrl: string | null;
  siteUrl: string;
}

export interface OrderEmailData {
  orderNumber: string;
  currency: "CAD" | "USD";
  test: boolean;
  items: { name: string; variant: string; quantity: number; totalCents: number }[];
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  taxLines: { label: string; amountCents: number }[];
  totalCents: number;
  refundedCents: number;
  shippingAddress: { fullName?: string; line1?: string; line2?: string; city?: string; region?: string; postalCode?: string; country?: string } | null;
  adminUrl?: string;
}

export type EmailData =
  | { template: "newsletter_confirmation"; confirmUrl: string; unsubscribeUrl: string }
  | { template: "order_confirmation"; order: OrderEmailData }
  | { template: "order_shipped"; order: OrderEmailData; carrier: string | null; trackingNumber: string; trackingUrl: string | null }
  | { template: "order_cancelled"; order: OrderEmailData; reason: string | null }
  | { template: "refund_processed"; order: OrderEmailData; amountCents: number }
  | { template: "support_received"; reference: string; message: string }
  | { template: "support_reply"; reference: string; reply: string }
  | { template: "return_update"; order: OrderEmailData; status: string; note: string | null }
  | { template: "privacy_update"; kind: string; status: string; note: string | null; reference?: string; verifyUrl?: string | null }
  | { template: "admin_privacy_request"; reference: string; kind: string; dueAt: string | null; adminUrl: string }
  | { template: "admin_new_order"; order: OrderEmailData }
  | { template: "admin_refund_failed" | "admin_extra_payment"; order: OrderEmailData; amountCents: number; reason?: string | null }
  | { template: "admin_dispute"; order: OrderEmailData; amountCents: number; reason: string; evidenceDueBy: string | null }
  | { template: "admin_support_urgent"; reference: string; subject: string; excerpt: string; adminUrl: string }
  | { template: "supplier_purchase_order"; poNumber: string; reference: string; note: string | null };

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
  /** Extra mail headers (List-Unsubscribe for newsletter emails). */
  headers?: Record<string, string>;
}

export type Overrides = Partial<Record<`${EmailTemplate}:${EmailLocale}`, Partial<TemplateCopy>>>;

const C = { cocoa: "#342b2b", muted: "#6b5e5e", border: "#eadfd7", blush: "#f4dde3", cream: "#fff9f5", rose: "#9e4f64" };
const SANS = "Arial, Helvetica, sans-serif";
const SERIF = "Georgia, 'Times New Roman', serif";

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Only https links (or a local development site) end up in an email. */
export function safeUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:" || (parsed.protocol === "http:" && ["localhost", "127.0.0.1"].includes(parsed.hostname))) return parsed.toString();
  } catch {
    // invalid URL
  }
  return null;
}

type Block =
  | { kind: "p"; text: string; muted?: boolean }
  | { kind: "button"; label: string; url: string | null }
  | { kind: "order"; order: OrderEmailData }
  | { kind: "rows"; rows: [string, string][] }
  | { kind: "quote"; title: string; text: string };

const RETURN_STATUS: Record<EmailLocale, Record<string, string>> = {
  fr: {
    requested: "Demande reçue : nous l'examinons.",
    under_review: "Demande en cours d'examen.",
    approved: "Retour accepté. Les instructions d'envoi suivent ci-dessous.",
    rejected: "Retour refusé.",
    received: "Colis retourné reçu : le remboursement est en préparation.",
    refunded: "Retour remboursé.",
    closed: "Demande close.",
  },
  en: {
    requested: "Request received: we are reviewing it.",
    under_review: "Request under review.",
    approved: "Return accepted. Shipping instructions below.",
    rejected: "Return declined.",
    received: "Returned parcel received: your refund is being prepared.",
    refunded: "Return refunded.",
    closed: "Request closed.",
  },
};

const PRIVACY_KIND: Record<EmailLocale, Record<string, string>> = {
  fr: { access: "accès à vos données", correction: "correction de vos données", deletion: "suppression de vos données", portability: "copie de vos données", withdraw_consent: "retrait de consentement" },
  en: { access: "access to your data", correction: "correction of your data", deletion: "deletion of your data", portability: "copy of your data", withdraw_consent: "consent withdrawal" },
};
const PRIVACY_STATUS: Record<EmailLocale, Record<string, string>> = {
  fr: { received: "Demande reçue.", verifying: "Vérification de votre identité.", in_progress: "Demande en cours de traitement.", completed: "Demande traitée.", rejected: "Demande refusée." },
  en: { received: "Request received.", verifying: "Verifying your identity.", in_progress: "Request in progress.", completed: "Request completed.", rejected: "Request declined." },
};

function fill(text: string, vars: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (match, key: string) => vars[key] ?? match);
}

function orderAmount(data: EmailData): number | null {
  if ("amountCents" in data && typeof data.amountCents === "number") return data.amountCents;
  if ("order" in data) return data.order.totalCents;
  return null;
}

function blocksFor(data: EmailData, locale: EmailLocale, money: (cents: number) => string, store: StoreIdentity): Block[] {
  const L = LABELS[locale];
  switch (data.template) {
    case "newsletter_confirmation":
      return [{ kind: "button", label: L.confirm!, url: data.confirmUrl }, { kind: "p", text: L.notMe!, muted: true }];
    case "order_confirmation":
      return [{ kind: "order", order: data.order }];
    case "order_shipped":
      return [
        {
          kind: "rows",
          rows: [
            ...(data.carrier ? ([[L.carrier!, data.carrier]] as [string, string][]) : []),
            [L.tracking!, data.trackingNumber],
          ],
        },
        { kind: "button", label: L.trackParcel!, url: data.trackingUrl },
        { kind: "order", order: data.order },
      ];
    case "order_cancelled":
      return [
        ...(data.reason ? ([{ kind: "rows", rows: [[L.reason!, data.reason]] }] as Block[]) : []),
        { kind: "p", text: L.refundAfterCancel! },
      ];
    case "refund_processed":
      return [{ kind: "order", order: data.order }];
    case "support_received":
      return [{ kind: "rows", rows: [["Référence", data.reference]] }, { kind: "quote", title: L.yourMessage!, text: data.message }];
    case "support_reply":
      return [{ kind: "quote", title: L.ourReply!, text: data.reply }, { kind: "rows", rows: [["Référence", data.reference]] }];
    case "return_update":
      return [
        { kind: "rows", rows: [[L.status!, RETURN_STATUS[locale][data.status] ?? data.status]] },
        ...(data.note ? ([{ kind: "quote", title: L.nextSteps!, text: data.note }] as Block[]) : []),
      ];
    case "privacy_update":
      return [
        {
          kind: "rows",
          rows: [
            ...(data.reference ? ([["Référence", data.reference]] as [string, string][]) : []),
            ["", `${PRIVACY_KIND[locale][data.kind] ?? data.kind} — ${PRIVACY_STATUS[locale][data.status] ?? data.status}`],
          ],
        },
        ...(data.verifyUrl ? ([{ kind: "button", label: L.confirmRequest!, url: data.verifyUrl }] as Block[]) : []),
        ...(data.note ? ([{ kind: "quote", title: L.nextSteps!, text: data.note }] as Block[]) : []),
      ];
    case "admin_privacy_request":
      return [
        {
          kind: "rows",
          rows: [
            ["Référence", data.reference],
            ["Type", PRIVACY_KIND.fr[data.kind] ?? data.kind],
            ...(data.dueAt ? ([["Échéance", new Date(data.dueAt).toLocaleDateString("fr-CA", { timeZone: "America/Toronto" })]] as [string, string][]) : []),
          ],
        },
        { kind: "button", label: L.viewInAdmin!, url: data.adminUrl },
      ];
    case "admin_new_order":
      return [{ kind: "order", order: data.order }, { kind: "button", label: L.viewInAdmin!, url: data.order.adminUrl ?? null }];
    case "admin_refund_failed":
    case "admin_extra_payment":
      return [
        { kind: "rows", rows: [[L.order!, data.order.orderNumber], ["Montant", money(data.amountCents)], ...(data.reason ? ([[L.reason!, data.reason]] as [string, string][]) : [])] },
        { kind: "button", label: L.viewInAdmin!, url: data.order.adminUrl ?? null },
      ];
    case "admin_dispute":
      return [
        {
          kind: "rows",
          rows: [
            [L.order!, data.order.orderNumber],
            ["Montant", money(data.amountCents)],
            [L.reason!, data.reason],
            ...(data.evidenceDueBy ? ([["Échéance", new Date(data.evidenceDueBy).toLocaleString("fr-CA", { timeZone: "America/Toronto" })]] as [string, string][]) : []),
          ],
        },
        { kind: "button", label: L.viewInAdmin!, url: data.order.adminUrl ?? null },
      ];
    case "admin_support_urgent":
      return [
        { kind: "rows", rows: [["Référence", data.reference], ["Sujet", data.subject]] },
        { kind: "quote", title: "Extrait", text: data.excerpt },
        { kind: "button", label: L.viewInAdmin!, url: data.adminUrl },
      ];
    case "supplier_purchase_order":
      return [
        { kind: "rows", rows: [["Bon de commande", data.poNumber], ["Référence", data.reference]] },
        ...(data.note ? ([{ kind: "quote", title: "Note", text: data.note }] as Block[]) : []),
        { kind: "p", text: `${store.legalName ?? store.name}${store.supportEmail ? ` — ${store.supportEmail}` : ""}`, muted: true },
      ];
  }
}

function orderHtml(order: OrderEmailData, locale: EmailLocale, money: (cents: number) => string): string {
  const L = LABELS[locale];
  const row = (label: string, value: string, strong = false) =>
    `<tr><td style="padding:4px 0;font-family:${SANS};font-size:14px;color:${C.cocoa};${strong ? "font-weight:bold;" : ""}">${escapeHtml(label)}</td><td align="right" style="padding:4px 0;font-family:${SANS};font-size:14px;color:${C.cocoa};${strong ? "font-weight:bold;" : ""}">${escapeHtml(value)}</td></tr>`;
  const items = order.items
    .map(
      (item) =>
        `<tr><td style="padding:8px 0;border-bottom:1px solid ${C.border};font-family:${SANS};font-size:14px;color:${C.cocoa};">${escapeHtml(item.name)}<br><span style="color:${C.muted};font-size:13px;">${escapeHtml(item.variant)} × ${item.quantity}</span></td><td align="right" valign="top" style="padding:8px 0;border-bottom:1px solid ${C.border};font-family:${SANS};font-size:14px;color:${C.cocoa};">${escapeHtml(money(item.totalCents))}</td></tr>`,
    )
    .join("");
  const address = order.shippingAddress
    ? [order.shippingAddress.fullName, order.shippingAddress.line1, order.shippingAddress.line2, [order.shippingAddress.city, order.shippingAddress.region, order.shippingAddress.postalCode].filter(Boolean).join(" ")]
        .filter(Boolean)
        .map((line) => escapeHtml(String(line)))
        .join("<br>")
    : "";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0;">
<tr><td colspan="2" style="padding-bottom:6px;font-family:${SANS};font-size:12px;letter-spacing:1px;text-transform:uppercase;color:${C.rose};">${escapeHtml(L.order!)} ${escapeHtml(order.orderNumber)}</td></tr>
${items}
${row(L.subtotal!, money(order.subtotalCents))}
${order.discountCents ? row(L.discount!, `−${money(order.discountCents)}`) : ""}
${row(L.shipping!, money(order.shippingCents))}
${order.taxLines.map((tax) => row(tax.label, money(tax.amountCents))).join("")}
${row(L.total!, money(order.totalCents), true)}
${order.refundedCents ? row(L.refunded!, `−${money(order.refundedCents)}`) : ""}
</table>
${address ? `<p style="margin:0 0 16px;font-family:${SANS};font-size:13px;line-height:1.5;color:${C.muted};"><strong style="color:${C.cocoa};">${escapeHtml(L.shipTo!)}</strong><br>${address}</p>` : ""}`;
}

function orderText(order: OrderEmailData, locale: EmailLocale, money: (cents: number) => string): string {
  const L = LABELS[locale];
  return [
    `${L.order} ${order.orderNumber}`,
    ...order.items.map((item) => `- ${item.name} — ${item.variant} × ${item.quantity} : ${money(item.totalCents)}`),
    `${L.subtotal} : ${money(order.subtotalCents)}`,
    ...(order.discountCents ? [`${L.discount} : −${money(order.discountCents)}`] : []),
    `${L.shipping} : ${money(order.shippingCents)}`,
    ...order.taxLines.map((tax) => `${tax.label} : ${money(tax.amountCents)}`),
    `${L.total} : ${money(order.totalCents)}`,
    ...(order.refundedCents ? [`${L.refunded} : −${money(order.refundedCents)}`] : []),
  ].join("\n");
}

export function renderEmail(
  data: EmailData,
  options: { locale: EmailLocale; store: StoreIdentity; overrides?: Overrides; unsubscribeUrl?: string | null },
): RenderedEmail {
  const { locale, store } = options;
  const isAdmin = data.template.startsWith("admin_") || data.template === "supplier_purchase_order";
  const textLocale: EmailLocale = isAdmin ? "fr" : locale;
  const L = LABELS[textLocale];
  const currency = "order" in data ? data.order.currency : "CAD";
  const money = (cents: number) => formatMoney(cents, currency, textLocale);
  const amount = orderAmount(data);
  const vars = {
    orderNumber: "order" in data ? data.order.orderNumber : "poNumber" in data ? data.poNumber : "reference" in data && data.reference ? data.reference : "",
    storeName: store.name,
    amount: amount === null ? "" : money(amount),
  };
  const base = COPY[textLocale][data.template];
  const override = options.overrides?.[`${data.template}:${textLocale}`] ?? {};
  const copy = {
    subject: fill(override.subject || base.subject, vars),
    heading: fill(override.heading || base.heading, vars),
    intro: fill(override.intro || base.intro, vars),
  };
  const test = "order" in data && data.order.test;
  const blocks = blocksFor(data, textLocale, money, store);
  const newsletter = data.template === "newsletter_confirmation";
  const unsubscribeUrl = safeUrl(newsletter ? data.unsubscribeUrl : options.unsubscribeUrl);

  // ---- HTML
  const p = (text: string, muted = false) =>
    `<p style="margin:0 0 16px;font-family:${SANS};font-size:${muted ? 13 : 15}px;line-height:1.6;color:${muted ? C.muted : C.cocoa};">${escapeHtml(text).replace(/\n/g, "<br>")}</p>`;
  const blockHtml = (block: Block): string => {
    switch (block.kind) {
      case "p":
        return p(block.text, block.muted);
      case "button": {
        const url = safeUrl(block.url);
        return url
          ? `<p style="margin:8px 0 24px;"><a href="${escapeHtml(url)}" style="display:inline-block;background:${C.cocoa};color:#ffffff;text-decoration:none;padding:12px 26px;border-radius:999px;font-family:${SANS};font-size:15px;font-weight:bold;">${escapeHtml(block.label)}</a></p>`
          : "";
      }
      case "order":
        return orderHtml(block.order, textLocale, money);
      case "rows":
        return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;background:${C.cream};border-radius:12px;">${block.rows
          .map(
            ([label, value]) =>
              `<tr><td style="padding:8px 14px;font-family:${SANS};font-size:13px;color:${C.muted};">${escapeHtml(label)}</td><td style="padding:8px 14px;font-family:${SANS};font-size:14px;color:${C.cocoa};">${escapeHtml(value)}</td></tr>`,
          )
          .join("")}</table>`;
      case "quote":
        return `<div style="margin:0 0 16px;padding:14px 16px;border-left:3px solid ${C.blush};background:${C.cream};"><p style="margin:0 0 6px;font-family:${SANS};font-size:12px;letter-spacing:1px;text-transform:uppercase;color:${C.rose};">${escapeHtml(block.title)}</p>${p(block.text)}</div>`;
    }
  };

  const logo = safeUrl(store.logoUrl);
  const brand = logo
    ? `<img src="${escapeHtml(logo)}" alt="${escapeHtml(store.name)}" height="48" style="height:48px;border:0;">`
    : `<span style="font-family:${SERIF};font-size:22px;letter-spacing:4px;color:${C.cocoa};text-transform:uppercase;">${escapeHtml(store.name)}</span>`;
  const identity = [store.legalName ?? store.name, store.address].filter(Boolean).join(" — ");
  const footerLines = [
    test ? L.testNotice! : null,
    store.supportEmail ? `${L.questions} ${store.supportEmail}` : null,
    identity || null,
    newsletter ? L.whyNewsletter! : isAdmin ? null : L.whyTransactional!,
  ].filter((line): line is string => Boolean(line));

  const html = `<!doctype html>
<html lang="${textLocale}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><title>${escapeHtml(copy.subject)}</title></head>
<body style="margin:0;padding:0;background:${C.cream};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(copy.intro.slice(0, 120))}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.cream};"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid ${C.border};border-radius:16px;">
<tr><td align="center" style="padding:28px 32px 12px;">${brand}</td></tr>
<tr><td style="padding:8px 32px 0;"><h1 style="margin:0 0 12px;font-family:${SERIF};font-weight:normal;font-size:28px;line-height:1.25;color:${C.cocoa};">${escapeHtml(copy.heading)}</h1></td></tr>
<tr><td style="padding:0 32px 20px;">${p(copy.intro)}${blocks.map(blockHtml).join("\n")}</td></tr>
</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;"><tr><td style="padding:16px 32px;text-align:center;">
${footerLines.map((line) => `<p style="margin:0 0 6px;font-family:${SANS};font-size:12px;line-height:1.5;color:${C.muted};">${escapeHtml(line)}</p>`).join("")}
${unsubscribeUrl ? `<p style="margin:0;font-family:${SANS};font-size:12px;"><a href="${escapeHtml(unsubscribeUrl)}" style="color:${C.rose};">${escapeHtml(L.unsubscribe!)}</a></p>` : ""}
</td></tr></table>
</td></tr></table>
</body>
</html>`;

  // ---- Text
  const blockText = (block: Block): string => {
    switch (block.kind) {
      case "p":
        return block.text;
      case "button": {
        const url = safeUrl(block.url);
        return url ? `${block.label} : ${url}` : "";
      }
      case "order":
        return orderText(block.order, textLocale, money);
      case "rows":
        return block.rows.map(([label, value]) => (label ? `${label} : ${value}` : value)).join("\n");
      case "quote":
        return `${block.title}\n${block.text}`;
    }
  };
  const text = [
    copy.heading,
    "",
    copy.intro,
    "",
    ...blocks.map(blockText).filter(Boolean).flatMap((t) => [t, ""]),
    "—",
    ...footerLines,
    ...(unsubscribeUrl ? [`${L.unsubscribe} : ${unsubscribeUrl}`] : []),
  ].join("\n");

  return {
    subject: copy.subject,
    html,
    text,
    headers: unsubscribeUrl
      ? { "List-Unsubscribe": `<${unsubscribeUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" }
      : undefined,
  };
}

/** Sample data for previews in the admin. */
export const SAMPLE_ORDER: OrderEmailData = {
  orderNumber: "SWB-0001234",
  currency: "CAD",
  test: true,
  items: [
    { name: "Sérum éclat (exemple)", variant: "30 ml", quantity: 1, totalCents: 3400 },
    { name: "Crème hydratante (exemple)", variant: "50 ml", quantity: 2, totalCents: 5600 },
  ],
  subtotalCents: 9000,
  discountCents: 900,
  shippingCents: 995,
  taxLines: [{ label: "TVH 13 %", amountCents: 1182 }],
  totalCents: 10277,
  refundedCents: 0,
  shippingAddress: { fullName: "Camille Exemple", line1: "123, rue Exemple", city: "Ottawa", region: "ON", postalCode: "K1A 0B1", country: "CA" },
  adminUrl: "http://localhost:3000/fr/admin/commandes",
};

export function sampleData(template: EmailTemplate, siteUrl: string): EmailData {
  const order = SAMPLE_ORDER;
  switch (template) {
    case "newsletter_confirmation":
      return { template, confirmUrl: `${siteUrl}/fr/infolettre/confirmation`, unsubscribeUrl: `${siteUrl}/fr/infolettre/desinscription` };
    case "order_confirmation":
    case "admin_new_order":
      return { template, order };
    case "order_shipped":
      return { template, order, carrier: "Postes Canada", trackingNumber: "1234 5678 9012 3456", trackingUrl: "https://www.canadapost-postescanada.ca/" };
    case "order_cancelled":
      return { template, order, reason: "Rupture de stock chez le fournisseur" };
    case "refund_processed":
      return { template, order: { ...order, refundedCents: 3400 }, amountCents: 3400 };
    case "support_received":
      return { template, reference: "SUP-0001", message: "Bonjour, je voudrais savoir quand ma commande arrivera." };
    case "support_reply":
      return { template, reference: "SUP-0001", reply: "Bonjour, votre colis est en route : le numéro de suivi vous a été envoyé ce matin." };
    case "return_update":
      return { template, order, status: "approved", note: "Renvoyez l'article non ouvert dans les 14 jours à l'adresse indiquée." };
    case "privacy_update":
      return { template, kind: "access", status: "verifying", note: null, reference: "PRIV-0001001", verifyUrl: `${siteUrl}/fr/demande-donnees-personnelles/verification` };
    case "admin_privacy_request":
      return { template, reference: "PRIV-0001001", kind: "deletion", dueAt: new Date().toISOString(), adminUrl: `${siteUrl}/fr/admin/donnees-personnelles` };
    case "admin_refund_failed":
    case "admin_extra_payment":
      return { template, order, amountCents: 3400, reason: "exemple" };
    case "admin_dispute":
      return { template, order, amountCents: 10277, reason: "fraudulent", evidenceDueBy: null };
    case "admin_support_urgent":
      return { template, reference: "SUP-0002", subject: "Réaction cutanée", excerpt: "J'ai une réaction après utilisation…", adminUrl: `${siteUrl}/fr/admin` };
    case "supplier_purchase_order":
      return { template, poNumber: "PO-0001001", reference: "SWB-0001234", note: null };
  }
}
