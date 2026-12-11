import type { Localized } from "@/lib/domain/types";

// Information and policy pages. Legal pages are TEMPLATES: they must be completed
// ([placeholders]) and reviewed by a legal professional before sales open.

export type InfoPageId =
  | "about"
  | "contact"
  | "faq"
  | "shipping"
  | "returns"
  | "refunds"
  | "terms"
  | "privacy"
  | "cookies"
  | "accessibility";

export interface InfoSection {
  heading: Localized;
  paragraphs: { fr: string[]; en: string[] };
}

export interface InfoPage {
  title: Localized;
  intro: Localized;
  legalTemplate: boolean;
  sections: InfoSection[];
}

const s = (headingFr: string, headingEn: string, fr: string[], en: string[]): InfoSection => ({
  heading: { fr: headingFr, en: headingEn },
  paragraphs: { fr, en },
});

export const INFO_PAGES: Record<InfoPageId, InfoPage> = {
  about: {
    title: { fr: "À propos", en: "About" },
    intro: {
      fr: "Sweet Web Beauty est une boutique en ligne de soins pour le visage et le corps, pensée pour les clientes du Canada et des États-Unis.",
      en: "Sweet Web Beauty is an online shop for face and body care, designed for customers in Canada and the United States.",
    },
    legalTemplate: false,
    sections: [
      s(
        "Notre approche",
        "Our approach",
        [
          "Nous sélectionnons des soins dont la composition complète (INCI) est connue et affichée. Chaque produit fait l'objet d'une vérification interne de conformité pour chaque pays avant d'y être proposé.",
          "Nos descriptions parlent de textures, d'usages et de sensations. Nous ne promettons pas de résultats médicaux.",
        ],
        [
          "We select products whose full ingredient list (INCI) is known and displayed. Each product goes through an internal compliance review for each country before it is offered there.",
          "Our descriptions talk about textures, uses and feel. We do not promise medical results.",
        ],
      ),
      s(
        "Comment vos commandes sont expédiées",
        "How your orders are shipped",
        [
          "Sweet Web Beauty travaille avec des fournisseurs partenaires qui peuvent expédier directement les produits à votre adresse. Une commande peut donc arriver en plusieurs colis. Les délais affichés reposent sur les données de nos fournisseurs.",
        ],
        [
          "Sweet Web Beauty works with partner suppliers who may ship products directly to your address. An order may therefore arrive in several parcels. Displayed delivery times are based on our suppliers' data.",
        ],
      ),
      s(
        "Qui sommes-nous",
        "Who we are",
        ["[Raison sociale], [adresse de l'entreprise], [numéro d'entreprise]."],
        ["[Legal business name], [business address], [business number]."],
      ),
    ],
  },
  contact: {
    title: { fr: "Contact", en: "Contact" },
    intro: {
      fr: "Une question sur un produit ou une commande ? Écrivez-nous, nous répondons en français et en anglais.",
      en: "A question about a product or an order? Write to us — we answer in English and French.",
    },
    legalTemplate: false,
    sections: [
      s(
        "Nous écrire",
        "Write to us",
        [
          "Courriel : [adresse de support à configurer]. Délai de réponse habituel : [2] jours ouvrables.",
          "Pour une commande, indiquez votre numéro de commande (format SWB-0000000).",
        ],
        [
          "Email: [support address to be configured]. Usual response time: [2] business days.",
          "For an order, include your order number (format SWB-0000000).",
        ],
      ),
      s(
        "Réaction cutanée",
        "Skin reaction",
        [
          "Si un produit provoque une réaction, cessez de l'utiliser, consultez un professionnel de la santé si nécessaire, puis contactez-nous en précisant le produit et le numéro de lot. Ne nous envoyez pas de données médicales détaillées.",
        ],
        [
          "If a product causes a reaction, stop using it, consult a health professional if needed, then contact us with the product and batch number. Please do not send us detailed medical information.",
        ],
      ),
    ],
  },
  faq: {
    title: { fr: "Questions fréquentes", en: "Frequently asked questions" },
    intro: { fr: "Les réponses aux questions les plus courantes.", en: "Answers to the most common questions." },
    legalTemplate: false,
    sections: [
      s(
        "Où livrez-vous ?",
        "Where do you ship?",
        ["Au Canada et aux États-Unis (50 États et district de Columbia)."],
        ["To Canada and the United States (50 states and the District of Columbia)."],
      ),
      s(
        "Dans quelle devise vais-je payer ?",
        "Which currency will I pay in?",
        [
          "En dollars canadiens (CAD) si vous choisissez le Canada, en dollars américains (USD) pour les États-Unis. La devise affichée dans le panier est celle du paiement : elle ne change jamais en cours de route.",
        ],
        [
          "In Canadian dollars (CAD) if you choose Canada, in US dollars (USD) for the United States. The currency shown in the cart is the payment currency: it never changes along the way.",
        ],
      ),
      s(
        "Les taxes sont-elles incluses ?",
        "Are taxes included?",
        [
          "Les prix sont affichés hors taxes. Les taxes applicables à votre province ou État sont calculées dans le panier avant le paiement.",
        ],
        [
          "Prices are shown before tax. Taxes that apply to your province or state are calculated in the cart before payment.",
        ],
      ),
      s(
        "Puis-je retourner un produit ouvert ?",
        "Can I return an opened product?",
        [
          "Pour des raisons d'hygiène, les produits ouverts ne sont généralement pas repris, sauf s'ils sont défectueux, abîmés ou non conformes à leur description. Voir la politique de retours.",
        ],
        [
          "For hygiene reasons, opened products are generally not accepted, unless they are defective, damaged or not as described. See the returns policy.",
        ],
      ),
      s(
        "Les avis sont-ils vérifiés ?",
        "Are reviews verified?",
        [
          "Oui. Seules les clientes ayant reçu un produit peuvent le noter, et les avis sont publiés quelle que soit leur note.",
        ],
        ["Yes. Only customers who received a product can review it, and reviews are published whatever their rating."],
      ),
      s(
        "Dois-je créer un compte ?",
        "Do I need an account?",
        ["Non. Vous pourrez commander en tant qu'invitée ; un compte permet de suivre vos commandes et vos adresses."],
        ["No. You will be able to check out as a guest; an account lets you follow your orders and save addresses."],
      ),
    ],
  },
  shipping: {
    title: { fr: "Livraison", en: "Shipping" },
    intro: {
      fr: "Livraison au Canada et aux États-Unis. Les frais et délais sont affichés dans le panier avant le paiement.",
      en: "Shipping to Canada and the United States. Costs and delivery times are shown in the cart before payment.",
    },
    legalTemplate: true,
    sections: [
      s(
        "Frais et délais",
        "Costs and delivery times",
        [
          "Les frais dépendent de la destination et du poids du colis. Livraison offerte à partir de [montant] selon le pays.",
          "Les délais affichés sont des estimations fondées sur les données de nos fournisseurs et transporteurs ; s'ils ne sont pas disponibles, nous l'indiquons plutôt que de promettre une date.",
        ],
        [
          "Costs depend on the destination and parcel weight. Free shipping from [amount] depending on the country.",
          "Displayed times are estimates based on our suppliers' and carriers' data; when no reliable data exists we say so rather than promise a date.",
        ],
      ),
      s(
        "Expéditions multiples",
        "Multiple parcels",
        [
          "Certains produits sont expédiés directement par nos fournisseurs. Une commande peut arriver en plusieurs colis, chacun avec son numéro de suivi.",
        ],
        ["Some products are shipped directly by our suppliers. An order may arrive in several parcels, each with its own tracking number."],
      ),
      s(
        "Droits et taxes à l'importation",
        "Import duties and taxes",
        [
          "Si un colis traverse une frontière, des droits ou taxes d'importation peuvent s'appliquer. [Préciser : inclus dans le prix (DDP) ou à la charge de la cliente à la livraison (DAP).] Cette information est rappelée avant le paiement.",
        ],
        [
          "If a parcel crosses a border, import duties or taxes may apply. [Specify: included in the price (DDP) or paid by the customer on delivery (DAP).] This is restated before payment.",
        ],
      ),
    ],
  },
  returns: {
    title: { fr: "Retours", en: "Returns" },
    intro: {
      fr: "Notre politique de retours tient compte de l'hygiène propre aux cosmétiques, sans limiter vos droits légaux.",
      en: "Our returns policy accounts for the hygiene constraints of cosmetics, without limiting your legal rights.",
    },
    legalTemplate: true,
    sections: [
      s(
        "Produits non ouverts",
        "Unopened products",
        ["Vous pouvez demander le retour d'un produit non ouvert, dans son emballage d'origine scellé, dans les [30] jours suivant la livraison."],
        ["You may request a return for an unopened product, in its original sealed packaging, within [30] days of delivery."],
      ),
      s(
        "Produits ouverts",
        "Opened products",
        [
          "Pour des raisons d'hygiène et de sécurité, les produits ouverts ne sont pas repris, sauf s'ils sont défectueux, endommagés à la livraison ou non conformes à leur description.",
        ],
        [
          "For hygiene and safety reasons, opened products are not accepted unless they are defective, damaged on delivery or not as described.",
        ],
      ),
      s(
        "Vos droits légaux",
        "Your legal rights",
        [
          "Cette politique ne limite pas les droits que vous accordent les lois de votre province ou État (par exemple, la garantie légale prévue par la Loi sur la protection du consommateur du Québec).",
        ],
        [
          "This policy does not limit the rights granted by the laws of your province or state (for example, the legal warranty under Quebec's Consumer Protection Act).",
        ],
      ),
      s(
        "Faire une demande",
        "Making a request",
        [
          "Indiquez votre numéro de commande, le produit concerné et le motif ; des photos peuvent être ajoutées. Nous vous répondons sous [3] jours ouvrables.",
        ],
        ["Provide your order number, the product and the reason; photos may be added. We reply within [3] business days."],
      ),
    ],
  },
  refunds: {
    title: { fr: "Remboursements", en: "Refunds" },
    intro: {
      fr: "Comment et quand vous êtes remboursée.",
      en: "How and when you are refunded.",
    },
    legalTemplate: true,
    sections: [
      s(
        "Mode de remboursement",
        "Refund method",
        [
          "Les remboursements sont effectués sur le moyen de paiement utilisé, dans la devise de la commande, dans les [10] jours suivant l'acceptation du retour. Le délai d'affichage sur votre relevé dépend de votre banque.",
        ],
        [
          "Refunds are issued to the original payment method, in the order currency, within [10] days of the return being accepted. When it appears on your statement depends on your bank.",
        ],
      ),
      s(
        "Remboursement total ou partiel",
        "Full or partial refund",
        [
          "Un remboursement peut être total ou partiel (par exemple, un seul article d'une commande). Le détail figure dans le courriel de confirmation et dans votre compte.",
        ],
        [
          "A refund can be full or partial (for example, a single item in an order). Details appear in the confirmation email and in your account.",
        ],
      ),
      s(
        "Frais de livraison",
        "Shipping costs",
        [
          "[Préciser : frais initiaux remboursés en cas de produit défectueux ou d'erreur ; frais de retour à la charge de …]",
        ],
        ["[Specify: original shipping refunded for defective items or errors; return shipping paid by …]"],
      ),
    ],
  },
  terms: {
    title: { fr: "Conditions générales de vente", en: "Terms and conditions of sale" },
    intro: {
      fr: "Ces conditions encadrent les ventes conclues sur le site Sweet Web Beauty.",
      en: "These terms govern sales made on the Sweet Web Beauty website.",
    },
    legalTemplate: true,
    sections: [
      s(
        "Vendeur",
        "Seller",
        ["[Raison sociale], [adresse], [numéro d'entreprise], [courriel]."],
        ["[Legal business name], [address], [business number], [email]."],
      ),
      s(
        "Prix et devises",
        "Prices and currencies",
        [
          "Les prix sont indiqués en dollars canadiens (CAD) pour le Canada et en dollars américains (USD) pour les États-Unis, hors taxes. Les frais de livraison et les taxes sont affichés avant le paiement.",
        ],
        [
          "Prices are shown in Canadian dollars (CAD) for Canada and US dollars (USD) for the United States, before tax. Shipping costs and taxes are shown before payment.",
        ],
      ),
      s(
        "Commande et paiement",
        "Orders and payment",
        [
          "La commande est confirmée uniquement après la vérification du paiement par notre prestataire. Une confirmation vous est envoyée par courriel.",
        ],
        ["An order is confirmed only after the payment has been verified by our payment provider. A confirmation is sent to you by email."],
      ),
      s(
        "Disponibilité",
        "Availability",
        [
          "Nos produits sont expédiés par des fournisseurs partenaires. En cas d'indisponibilité après la commande, vous êtes informée et remboursée de l'article concerné.",
        ],
        ["Our products are shipped by partner suppliers. If an item becomes unavailable after you order, you are informed and refunded for that item."],
      ),
      s(
        "Droit applicable",
        "Governing law",
        ["[Préciser la province et les lois applicables, y compris pour les clientes des États-Unis.]"],
        ["[Specify the province and applicable laws, including for customers in the United States.]"],
      ),
    ],
  },
  privacy: {
    title: { fr: "Politique de confidentialité", en: "Privacy policy" },
    intro: {
      fr: "Nous recueillons seulement les renseignements nécessaires pour traiter vos commandes et, avec votre accord, vous écrire.",
      en: "We collect only the information needed to process your orders and, with your consent, to write to you.",
    },
    legalTemplate: true,
    sections: [
      s(
        "Responsable de la protection des renseignements personnels",
        "Person in charge of personal information",
        ["[Nom, fonction et coordonnées de la personne responsable.]"],
        ["[Name, title and contact details of the person in charge.]"],
      ),
      s(
        "Renseignements recueillis",
        "Information we collect",
        [
          "Identité et coordonnées, adresses de livraison, historique de commandes, échanges avec le service client. Les données de carte bancaire sont traitées par notre prestataire de paiement : nous ne conservons jamais les numéros de carte complets.",
          "Nous ne demandons aucune information médicale.",
        ],
        [
          "Identity and contact details, shipping addresses, order history, customer service exchanges. Card details are processed by our payment provider: we never store full card numbers.",
          "We do not ask for any medical information.",
        ],
      ),
      s(
        "Communication à des tiers",
        "Sharing with third parties",
        [
          "Fournisseurs partenaires (nom et adresse de livraison seulement, pour expédier votre commande), prestataire de paiement, envoi de courriels, hébergement. Certains prestataires peuvent stocker des données hors du Québec ou du Canada : [préciser les pays et l'évaluation réalisée].",
        ],
        [
          "Partner suppliers (name and shipping address only, to ship your order), payment provider, email delivery, hosting. Some providers may store data outside Quebec or Canada: [specify countries and the assessment performed].",
        ],
      ),
      s(
        "Vos droits",
        "Your rights",
        [
          "Accès, rectification, retrait du consentement, suppression lorsque la loi le permet. Écrivez à [adresse]. Vous pouvez aussi vous adresser au Commissariat à la protection de la vie privée du Canada ou, au Québec, à la Commission d'accès à l'information.",
        ],
        [
          "Access, correction, withdrawal of consent, deletion where the law allows. Write to [address]. You may also contact the Office of the Privacy Commissioner of Canada or, in Quebec, the Commission d'accès à l'information.",
        ],
      ),
      s(
        "Conservation",
        "Retention",
        ["[Préciser les durées : commandes et factures conservées le temps exigé par les lois fiscales ; prospects …]"],
        ["[Specify periods: orders and invoices kept as long as tax laws require; prospects …]"],
      ),
    ],
  },
  cookies: {
    title: { fr: "Politique des cookies", en: "Cookie policy" },
    intro: {
      fr: "Le site n'utilise que des cookies et stockages strictement nécessaires à son fonctionnement. Aucun traceur publicitaire ou de mesure d'audience n'est installé.",
      en: "The site only uses cookies and storage that are strictly necessary for it to work. No advertising or analytics trackers are used.",
    },
    legalTemplate: true,
    sections: [
      s(
        "Ce que nous enregistrons",
        "What we store",
        [
          "swb_locale (cookie, 1 an) : votre langue. swb_market (cookie, 1 an) : votre pays et votre devise. swb_cart_v1 (stockage local du navigateur) : identifiants et quantités des produits de votre panier, sans prix ni donnée personnelle.",
          "Lorsque les comptes clientes seront ouverts, des cookies de session sécurisés serviront à vous garder connectée.",
        ],
        [
          "swb_locale (cookie, 1 year): your language. swb_market (cookie, 1 year): your country and currency. swb_cart_v1 (browser local storage): product identifiers and quantities in your cart, with no prices or personal data.",
          "Once customer accounts open, secure session cookies will keep you signed in.",
        ],
      ),
      s(
        "Évolution",
        "Changes",
        [
          "Si des outils de mesure d'audience ou de marketing sont ajoutés, ils ne seront activés qu'avec votre consentement explicite, que vous pourrez retirer à tout moment.",
        ],
        ["If analytics or marketing tools are added, they will only run with your explicit consent, which you can withdraw at any time."],
      ),
    ],
  },
  accessibility: {
    title: { fr: "Accessibilité", en: "Accessibility" },
    intro: {
      fr: "Nous voulons que chacune puisse consulter et acheter sur Sweet Web Beauty, quel que soit son équipement ou sa situation.",
      en: "We want everyone to be able to browse and shop on Sweet Web Beauty, whatever their device or situation.",
    },
    legalTemplate: false,
    sections: [
      s(
        "Notre objectif",
        "Our goal",
        [
          "Le site vise le niveau AA des Règles pour l'accessibilité des contenus Web (WCAG) 2.2 : contrastes vérifiés, navigation au clavier, textes alternatifs, structure de titres, respect de la réduction des animations.",
        ],
        [
          "The site targets Web Content Accessibility Guidelines (WCAG) 2.2 level AA: checked contrast, keyboard navigation, text alternatives, heading structure, and respect for reduced-motion settings.",
        ],
      ),
      s(
        "Limites connues",
        "Known limitations",
        ["Un audit complet sera réalisé avant l'ouverture des ventes. Les résultats seront publiés ici."],
        ["A full audit will be carried out before sales open. The results will be published here."],
      ),
      s(
        "Nous signaler un problème",
        "Report a problem",
        ["Écrivez-nous à [adresse] en décrivant la page et la difficulté rencontrée. Nous répondons sous [5] jours ouvrables."],
        ["Write to us at [address] describing the page and the difficulty. We reply within [5] business days."],
      ),
    ],
  },
};
