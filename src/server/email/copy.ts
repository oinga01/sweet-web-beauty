// Default email texts, in French and English. The subject, title and
// introduction of each email can also be changed from the admin
// (Administration → Courriels) without touching this file.
// Placeholders: {orderNumber}, {storeName}, {amount}.

export type EmailLocale = "fr" | "en";

export interface TemplateCopy {
  subject: string;
  heading: string;
  intro: string;
}

export const CUSTOMER_TEMPLATES = [
  "newsletter_confirmation",
  "order_confirmation",
  "order_shipped",
  "order_cancelled",
  "refund_processed",
  "support_received",
  "support_reply",
  "return_update",
  "privacy_update",
] as const;

export const ADMIN_TEMPLATES = [
  "admin_new_order",
  "admin_refund_failed",
  "admin_dispute",
  "admin_extra_payment",
  "admin_support_urgent",
  "admin_privacy_request",
] as const;

export type CustomerTemplate = (typeof CUSTOMER_TEMPLATES)[number];
export type AdminTemplate = (typeof ADMIN_TEMPLATES)[number];
export type EmailTemplate = CustomerTemplate | AdminTemplate | "supplier_purchase_order";

export const TEMPLATE_NAMES: Record<EmailTemplate, string> = {
  newsletter_confirmation: "Infolettre — confirmation d'inscription",
  order_confirmation: "Confirmation de commande et de paiement",
  order_shipped: "Expédition (numéro de suivi)",
  order_cancelled: "Annulation de commande",
  refund_processed: "Remboursement effectué",
  support_received: "Support — accusé de réception",
  support_reply: "Support — réponse",
  return_update: "Retour — suivi de la demande",
  privacy_update: "Données personnelles — suivi de la demande",
  admin_new_order: "Alerte : nouvelle commande payée",
  admin_refund_failed: "Alerte : remboursement refusé",
  admin_dispute: "Alerte : litige bancaire",
  admin_extra_payment: "Alerte : double paiement remboursé",
  admin_support_urgent: "Alerte : demande client urgente",
  admin_privacy_request: "Alerte : demande sur les données personnelles",
  supplier_purchase_order: "Bon de commande fournisseur",
};

export const COPY: Record<EmailLocale, Record<EmailTemplate, TemplateCopy>> = {
  fr: {
    newsletter_confirmation: {
      subject: "Confirmez votre inscription à l'infolettre {storeName}",
      heading: "Encore une étape",
      intro:
        "Vous avez demandé à recevoir l'infolettre de {storeName} (nouveautés et conseils, environ une fois par mois). Confirmez-le en cliquant sur le bouton ci-dessous. Sans confirmation, vous ne recevrez rien.",
    },
    order_confirmation: {
      subject: "Votre commande {orderNumber} est confirmée",
      heading: "Merci pour votre commande !",
      intro: "Nous avons bien reçu votre paiement de {amount}. Voici le récapitulatif de votre commande {orderNumber}.",
    },
    order_shipped: {
      subject: "Votre commande {orderNumber} est en route",
      heading: "Votre colis est expédié",
      intro: "Bonne nouvelle : votre commande {orderNumber} a été remise au transporteur.",
    },
    order_cancelled: {
      subject: "Annulation de votre commande {orderNumber}",
      heading: "Votre commande est annulée",
      intro: "Votre commande {orderNumber} a été annulée.",
    },
    refund_processed: {
      subject: "Remboursement de {amount} pour la commande {orderNumber}",
      heading: "Votre remboursement est en route",
      intro:
        "Nous avons remboursé {amount} sur votre moyen de paiement pour la commande {orderNumber}. Selon votre banque, il apparaîtra sur votre relevé sous 5 à 10 jours ouvrables.",
    },
    support_received: {
      subject: "Nous avons bien reçu votre message",
      heading: "Merci de nous avoir écrit",
      intro: "Votre demande est enregistrée. Nous vous répondons en général sous 2 jours ouvrables.",
    },
    support_reply: {
      subject: "Réponse à votre demande",
      heading: "Notre réponse",
      intro: "Voici notre réponse à votre demande.",
    },
    return_update: {
      subject: "Votre demande de retour — commande {orderNumber}",
      heading: "Suivi de votre retour",
      intro: "Voici où en est votre demande de retour pour la commande {orderNumber}.",
    },
    privacy_update: {
      subject: "Votre demande concernant vos données personnelles",
      heading: "Suivi de votre demande",
      intro: "Voici où en est votre demande concernant vos données personnelles.",
    },
    admin_new_order: {
      subject: "Nouvelle commande payée : {orderNumber} ({amount})",
      heading: "Nouvelle commande",
      intro: "La commande {orderNumber} vient d'être payée. Passez-la au fournisseur depuis l'administration.",
    },
    admin_refund_failed: {
      subject: "Remboursement refusé — {orderNumber}",
      heading: "Remboursement refusé",
      intro: "Stripe a refusé un remboursement de {amount} pour la commande {orderNumber}. Vérifiez-le dans le tableau de bord Stripe.",
    },
    admin_dispute: {
      subject: "Litige bancaire — {orderNumber}",
      heading: "Litige ouvert",
      intro: "La banque de la cliente conteste un paiement de {amount} (commande {orderNumber}). Répondez dans le tableau de bord Stripe avant l'échéance.",
    },
    admin_extra_payment: {
      subject: "Double paiement remboursé — {orderNumber}",
      heading: "Paiement en trop remboursé",
      intro: "Un paiement supplémentaire de {amount} pour la commande {orderNumber} a été remboursé automatiquement.",
    },
    admin_privacy_request: {
      subject: "Demande sur les données personnelles — {orderNumber}",
      heading: "Demande à traiter sous 30 jours",
      intro: "Une demande vérifiée sur des données personnelles ({orderNumber}) attend votre traitement. La loi impose une réponse sous 30 jours.",
    },
    admin_support_urgent: {
      subject: "Demande client urgente",
      heading: "Demande urgente",
      intro: "Une demande client marquée urgente attend une réponse dans l'administration (Support).",
    },
    supplier_purchase_order: {
      subject: "Bon de commande {orderNumber} — {storeName}",
      heading: "Bon de commande",
      intro: "Veuillez trouver ci-joint notre bon de commande. Merci de nous confirmer sa prise en charge et de nous transmettre le numéro de suivi dès l'expédition.",
    },
  },
  en: {
    newsletter_confirmation: {
      subject: "Confirm your subscription to the {storeName} newsletter",
      heading: "One more step",
      intro:
        "You asked to receive the {storeName} newsletter (new arrivals and tips, about once a month). Please confirm with the button below. Without confirmation, you will receive nothing.",
    },
    order_confirmation: {
      subject: "Your order {orderNumber} is confirmed",
      heading: "Thank you for your order!",
      intro: "We have received your payment of {amount}. Here is the summary of your order {orderNumber}.",
    },
    order_shipped: {
      subject: "Your order {orderNumber} is on its way",
      heading: "Your parcel has shipped",
      intro: "Good news: your order {orderNumber} has been handed to the carrier.",
    },
    order_cancelled: {
      subject: "Your order {orderNumber} has been cancelled",
      heading: "Your order is cancelled",
      intro: "Your order {orderNumber} has been cancelled.",
    },
    refund_processed: {
      subject: "Refund of {amount} for order {orderNumber}",
      heading: "Your refund is on its way",
      intro:
        "We have refunded {amount} to your payment method for order {orderNumber}. Depending on your bank, it will appear on your statement within 5 to 10 business days.",
    },
    support_received: {
      subject: "We have received your message",
      heading: "Thank you for writing to us",
      intro: "Your request is recorded. We usually reply within 2 business days.",
    },
    support_reply: {
      subject: "Reply to your request",
      heading: "Our reply",
      intro: "Here is our reply to your request.",
    },
    return_update: {
      subject: "Your return request — order {orderNumber}",
      heading: "Your return",
      intro: "Here is the status of your return request for order {orderNumber}.",
    },
    privacy_update: {
      subject: "Your request about your personal information",
      heading: "Your request",
      intro: "Here is the status of your request about your personal information.",
    },
    admin_new_order: { subject: "New paid order: {orderNumber} ({amount})", heading: "New order", intro: "Order {orderNumber} has just been paid." },
    admin_refund_failed: { subject: "Refund declined — {orderNumber}", heading: "Refund declined", intro: "Stripe declined a refund of {amount} for order {orderNumber}." },
    admin_dispute: { subject: "Payment dispute — {orderNumber}", heading: "Dispute opened", intro: "A payment of {amount} is disputed (order {orderNumber})." },
    admin_extra_payment: { subject: "Double payment refunded — {orderNumber}", heading: "Extra payment refunded", intro: "An extra payment of {amount} for order {orderNumber} was refunded automatically." },
    admin_support_urgent: { subject: "Urgent customer request", heading: "Urgent request", intro: "An urgent customer request is waiting in the admin (Support)." },
    admin_privacy_request: { subject: "Personal information request — {orderNumber}", heading: "Request to answer within 30 days", intro: "A verified personal information request ({orderNumber}) is waiting." },
    supplier_purchase_order: {
      subject: "Purchase order {orderNumber} — {storeName}",
      heading: "Purchase order",
      intro: "Please find our purchase order attached. Kindly confirm it and send us the tracking number as soon as it ships.",
    },
  },
};

/** Labels shared by several templates. */
export const LABELS: Record<EmailLocale, Record<string, string>> = {
  fr: {
    order: "Commande",
    item: "Article",
    quantity: "Qté",
    subtotal: "Sous-total",
    discount: "Réduction",
    shipping: "Livraison",
    total: "Total payé",
    refunded: "Remboursé",
    shipTo: "Livraison à",
    carrier: "Transporteur",
    tracking: "Numéro de suivi",
    trackParcel: "Suivre mon colis",
    confirm: "Confirmer mon inscription",
    confirmRequest: "Confirmer ma demande",
    notMe: "Vous n'avez rien demandé ? Ignorez ce courriel : vous ne serez pas inscrite.",
    reason: "Motif",
    refundAfterCancel: "Si votre commande était payée, son remboursement intégral suit : vous recevrez un courriel de confirmation.",
    questions: "Une question ? Répondez simplement à ce courriel ou écrivez-nous à",
    whyTransactional: "Vous recevez ce courriel au sujet de votre commande ou de votre demande.",
    whyNewsletter: "Vous recevez ce courriel parce qu'une inscription à notre infolettre a été demandée avec cette adresse.",
    unsubscribe: "Se désinscrire",
    viewInAdmin: "Ouvrir dans l'administration",
    yourMessage: "Votre message",
    ourReply: "Notre réponse",
    status: "Statut",
    nextSteps: "Prochaines étapes",
    testNotice: "Courriel de test — aucune vente réelle.",
  },
  en: {
    order: "Order",
    item: "Item",
    quantity: "Qty",
    subtotal: "Subtotal",
    discount: "Discount",
    shipping: "Shipping",
    total: "Total paid",
    refunded: "Refunded",
    shipTo: "Shipping to",
    carrier: "Carrier",
    tracking: "Tracking number",
    trackParcel: "Track my parcel",
    confirm: "Confirm my subscription",
    confirmRequest: "Confirm my request",
    notMe: "Didn't ask for this? Just ignore this email: you will not be subscribed.",
    reason: "Reason",
    refundAfterCancel: "If your order was paid, a full refund follows: you will receive a confirmation email.",
    questions: "Questions? Simply reply to this email or write to",
    whyTransactional: "You are receiving this email about your order or your request.",
    whyNewsletter: "You are receiving this email because a subscription to our newsletter was requested with this address.",
    unsubscribe: "Unsubscribe",
    viewInAdmin: "Open in the admin",
    yourMessage: "Your message",
    ourReply: "Our reply",
    status: "Status",
    nextSteps: "Next steps",
    testNotice: "Test email — no real sale.",
  },
};
