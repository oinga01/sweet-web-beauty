// DEMONSTRATION DATA — development, test and preview environments only.
// Fictional products and brands, illustrated with generated drawings (no photos).
// Prices are placeholders. None of these products can ever be purchased:
// they are flagged `isDemo`, and the database refuses to approve demo products.
import type { Brand, CatalogData, Category, Localized, Product, ProductVariant, SkinConcern, SkinType } from "../domain/types";
import { DEFAULT_TYPE_KEY, REFERENCE_PRODUCT_TYPES } from "./product-types";

const L = (fr: string, en: string): Localized => ({ fr, en });

export const DEMO_BRANDS: Brand[] = [
  {
    id: "brand-swb-demo",
    slug: "sweet-web-beauty-demo",
    name: "Sweet Web Beauty (démo)",
    description: L(
      "Marque fictive utilisée pour présenter la future gamme privée Sweet Web Beauty.",
      "Fictional brand used to preview the future Sweet Web Beauty private label.",
    ),
    authorization: "private_label",
  },
  {
    id: "brand-nacre-demo",
    slug: "maison-nacre-demo",
    name: "Maison Nacre (démo)",
    description: L(
      "Marque fictive illustrant la revente d'une marque tierce. Autorisation de revente non vérifiée.",
      "Fictional brand illustrating third-party resale. Resale authorization not verified.",
    ),
    authorization: "unverified",
  },
];

const cat = (
  id: string,
  parentId: string | null,
  position: number,
  name: Localized,
  description: Localized = L("", ""),
): Category => ({ id, slug: id, parentId, name, description, position, requiresSpecialReview: false, defaultTypeId: null });

export const DEMO_CATEGORIES: Category[] = [
  cat("soins-visage", null, 1, L("Soins du visage", "Face care"), L("Nettoyer, hydrater, prendre soin : l'essentiel d'une routine visage.", "Cleanse, hydrate, care: the essentials of a face routine.")),
  cat("nettoyants", "soins-visage", 1, L("Nettoyants", "Cleansers")),
  cat("serums", "soins-visage", 2, L("Sérums", "Serums")),
  cat("cremes-hydratantes", "soins-visage", 3, L("Crèmes hydratantes", "Moisturizers")),
  cat("toniques", "soins-visage", 4, L("Toniques", "Toners")),
  cat("exfoliants", "soins-visage", 5, L("Exfoliants", "Exfoliators")),
  cat("masques", "soins-visage", 6, L("Masques", "Masks")),
  cat("contour-des-yeux", "soins-visage", 7, L("Soins contour des yeux", "Eye care")),
  cat("soins-corps", null, 2, L("Soins du corps", "Body care"), L("Textures enveloppantes pour une peau confortable.", "Comforting textures for the body.")),
  cat("lotions-corporelles", "soins-corps", 1, L("Lotions corporelles", "Body lotions")),
  cat("beurres-corporels", "soins-corps", 2, L("Beurres corporels", "Body butters")),
  cat("gommages", "soins-corps", 3, L("Gommages", "Body scrubs")),
  cat("huiles-corporelles", "soins-corps", 4, L("Huiles corporelles", "Body oils")),
  cat("soins-hydratants-corps", "soins-corps", 5, L("Soins hydratants", "Moisturizing care")),
  cat("routines", null, 3, L("Routines skincare", "Skincare routines"), L("Des sélections de produits pensées par type de peau.", "Product selections organized by skin type.")),
  cat("routine-hydratation", "routines", 1, L("Routine hydratation", "Hydration routine")),
  cat("routine-peau-seche", "routines", 2, L("Routine peau sèche", "Dry skin routine")),
  cat("routine-peau-grasse", "routines", 3, L("Routine peau grasse", "Oily skin routine")),
  cat("routine-peau-mixte", "routines", 4, L("Routine peau mixte", "Combination skin routine")),
  cat("routine-peau-sensible", "routines", 5, L("Routine peau sensible", "Sensitive skin routine")),
  cat("routine-eclat", "routines", 6, L("Routine éclat", "Radiance routine")),
  cat("coffrets", null, 4, L("Coffrets", "Gift sets"), L("Coffrets découverte, cadeaux et routines complètes.", "Discovery sets, gifts and complete routines.")),
  cat("coffrets-decouverte", "coffrets", 1, L("Coffrets découverte", "Discovery sets")),
  cat("coffrets-cadeaux", "coffrets", 2, L("Coffrets cadeaux", "Gift boxes")),
  cat("routines-completes", "coffrets", 3, L("Routines complètes", "Complete routines")),
];

const STANDARD_WARNING = L(
  "Usage externe uniquement. Éviter le contact avec les yeux. En cas d'irritation, cesser l'utilisation.",
  "For external use only. Avoid contact with eyes. Discontinue use if irritation occurs.",
);
const DEMO_REGULATORY = L(
  "Produit de démonstration : il n'est pas vendu et n'a fait l'objet d'aucune vérification réglementaire.",
  "Demonstration product: not for sale and not subject to any regulatory review.",
);

interface DemoVariantInput {
  key: string;
  name: Localized;
  size?: number;
  unit?: "ml" | "g";
  weightGrams: number;
  ca: number;
  us: number;
  availability?: ProductVariant["availability"];
  processing?: { min: number; max: number } | null;
}

interface DemoProductInput {
  slug: string;
  brandId: string;
  kind?: "single" | "bundle";
  categories: string[];
  name: Localized;
  short: Localized;
  description: Localized;
  howToUse: Localized;
  warnings?: Localized;
  ingredients: string[];
  skinTypes: SkinType[];
  concerns: SkinConcern[];
  visual: string;
  publishedAt: string;
  variants: DemoVariantInput[];
  related?: string[];
  bundle?: { variantId: string; quantity: number }[];
}

function demoProduct(input: DemoProductInput): Product {
  const id = `demo-${input.slug}`;
  return {
    id,
    slug: input.slug,
    kind: input.kind ?? "single",
    typeId: DEFAULT_TYPE_KEY,
    brandId: input.brandId,
    categoryIds: input.categories,
    primaryCategoryId: input.categories[0] ?? null,
    name: input.name,
    shortDescription: input.short,
    description: input.description,
    howToUse: input.howToUse,
    warnings: input.warnings ?? STANDARD_WARNING,
    regulatoryInfo: DEMO_REGULATORY,
    returnPolicyNote: null,
    countryOfOrigin: "CA",
    skinTypes: input.skinTypes,
    concerns: input.concerns,
    ingredients: input.ingredients,
    regulatoryClass: "cosmetic",
    approvals: {},
    status: "published",
    isDemo: true,
    publishedAt: input.publishedAt,
    images: [
      { url: `demo:${input.visual}`, alt: input.name, isDemo: true },
      { url: `demo:${input.visual.split(":")[0]}:cream`, alt: input.name, isDemo: true },
    ],
    variants: input.variants.map((v) => ({
      id: `${id}-${v.key}`,
      sku: `DEMO-${input.slug.toUpperCase().slice(0, 18)}-${v.key.toUpperCase()}`.replace(/[^A-Z0-9-]/g, ""),
      barcode: null,
      name: v.name,
      size: v.size && v.unit ? { value: v.size, unit: v.unit } : null,
      weightGrams: v.weightGrams,
      availability: v.availability ?? "available",
      prices: { CA: v.ca, US: v.us },
      sourcing: {
        shipsTo: { CA: true, US: true },
        processingDays: v.processing === undefined ? { min: 1, max: 3 } : v.processing,
      },
    })),
    relatedProductIds: (input.related ?? []).map((slug) => `demo-${slug}`),
    bundleItems: input.bundle ?? [],
    attributes: [],
    seo: { title: null, description: null },
  };
}

const ml = (n: number): Localized => L(`${n} ml`, `${n} ml`);

export const DEMO_PRODUCTS: Product[] = [
  demoProduct({
    slug: "nettoyant-creme-douceur",
    brandId: "brand-swb-demo",
    categories: ["nettoyants", "routine-hydratation", "routine-peau-seche", "routine-peau-sensible"],
    name: L("Nettoyant crème Douceur", "Douceur cream cleanser"),
    short: L("Une crème lavante onctueuse qui se rince sans tiraillement.", "A creamy wash that rinses off without a tight feeling."),
    description: L(
      "Texture crème qui se transforme en lait au contact de l'eau. Elle élimine les impuretés du quotidien et laisse la peau douce au toucher.",
      "A cream texture that turns milky with water. It removes everyday impurities and leaves skin soft to the touch.",
    ),
    howToUse: L("Matin et soir, masser sur peau humide puis rincer à l'eau tiède.", "Morning and evening, massage onto damp skin, then rinse with lukewarm water."),
    ingredients: ["Aqua", "Glycerin", "Coco-Glucoside", "Cetearyl Alcohol", "Caprylic/Capric Triglyceride", "Glyceryl Stearate", "Sodium Benzoate", "Citric Acid"],
    skinTypes: ["all"],
    concerns: ["cleansing", "comfort"],
    visual: "tube:blush",
    publishedAt: "2026-11-10T12:00:00Z",
    variants: [{ key: "150", name: ml(150), size: 150, unit: "ml", weightGrams: 190, ca: 2400, us: 1900 }],
    related: ["serum-rosee-hydratante", "creme-nuage"],
  }),
  demoProduct({
    slug: "serum-rosee-hydratante",
    brandId: "brand-swb-demo",
    categories: ["serums", "routine-hydratation", "routine-peau-mixte", "routine-eclat"],
    name: L("Sérum Rosée hydratant", "Rosée hydrating serum"),
    short: L("Un sérum aqueux à la glycérine et au hyaluronate de sodium.", "A water-light serum with glycerin and sodium hyaluronate."),
    description: L(
      "Sa texture fluide pénètre rapidement et laisse un fini frais, non collant. À appliquer avant la crème.",
      "Its fluid texture absorbs quickly and leaves a fresh, non-sticky finish. Apply before moisturizer.",
    ),
    howToUse: L("Appliquer 3 à 4 gouttes sur peau propre, matin et/ou soir.", "Apply 3 to 4 drops to clean skin, morning and/or evening."),
    ingredients: ["Aqua", "Glycerin", "Propanediol", "Sodium Hyaluronate", "Panthenol", "Allantoin", "Phenoxyethanol", "Ethylhexylglycerin"],
    skinTypes: ["dry", "normal", "combination"],
    concerns: ["hydration", "radiance"],
    visual: "dropper:rose",
    publishedAt: "2026-11-05T12:00:00Z",
    variants: [
      { key: "15", name: ml(15), size: 15, unit: "ml", weightGrams: 70, ca: 2400, us: 1900 },
      { key: "30", name: ml(30), size: 30, unit: "ml", weightGrams: 110, ca: 3800, us: 2900 },
    ],
    related: ["creme-nuage", "tonique-petales"],
  }),
  demoProduct({
    slug: "creme-nuage",
    brandId: "brand-swb-demo",
    categories: ["cremes-hydratantes", "routine-hydratation", "routine-peau-seche", "routine-peau-sensible"],
    name: L("Crème Nuage hydratante", "Nuage moisturizing cream"),
    short: L("Une crème légère et fondante pour le visage.", "A light, melting face cream."),
    description: L(
      "Une texture fouettée qui fond sur la peau et laisse une sensation de confort. Sans parfum ajouté.",
      "A whipped texture that melts into skin and leaves it feeling comfortable. No added fragrance.",
    ),
    howToUse: L("Appliquer matin et soir sur le visage et le cou.", "Apply morning and evening to face and neck."),
    ingredients: ["Aqua", "Glycerin", "Squalane", "Cetearyl Alcohol", "Butyrospermum Parkii Butter", "Tocopherol", "Xanthan Gum", "Phenoxyethanol"],
    skinTypes: ["dry", "normal", "sensitive"],
    concerns: ["hydration", "comfort", "nourishment"],
    visual: "jar:cream",
    publishedAt: "2026-10-28T12:00:00Z",
    variants: [{ key: "50", name: ml(50), size: 50, unit: "ml", weightGrams: 160, ca: 3400, us: 2600 }],
    related: ["serum-rosee-hydratante", "contour-yeux-velours"],
  }),
  demoProduct({
    slug: "tonique-petales",
    brandId: "brand-swb-demo",
    categories: ["toniques", "routine-peau-grasse", "routine-peau-mixte", "routine-eclat"],
    name: L("Tonique Pétales", "Pétales toner"),
    short: L("Une lotion tonique sans alcool à l'eau de rose.", "An alcohol-free toner with rose water."),
    description: L(
      "Complète le nettoyage et prépare la peau aux soins suivants. Sensation fraîche et douce.",
      "Completes cleansing and preps skin for the next steps. A fresh, soft feel.",
    ),
    howToUse: L("Appliquer avec les mains ou un coton après le nettoyage.", "Apply with hands or a cotton pad after cleansing."),
    ingredients: ["Rosa Damascena Flower Water", "Aqua", "Glycerin", "Betaine", "Panthenol", "Sodium Benzoate", "Citric Acid"],
    skinTypes: ["normal", "combination", "oily"],
    concerns: ["hydration", "radiance"],
    visual: "bottle:blush",
    publishedAt: "2026-10-15T12:00:00Z",
    variants: [{ key: "200", name: ml(200), size: 200, unit: "ml", weightGrams: 260, ca: 2600, us: 2000 }],
  }),
  demoProduct({
    slug: "exfoliant-doux-aha",
    brandId: "brand-swb-demo",
    categories: ["exfoliants", "routine-peau-grasse", "routine-eclat"],
    name: L("Exfoliant doux aux AHA", "Gentle AHA exfoliant"),
    short: L("Une lotion exfoliante à l'acide lactique, pour un usage 2 à 3 fois par semaine.", "A lactic acid exfoliating lotion, for use 2 to 3 times a week."),
    description: L(
      "Lisse le grain de peau au toucher grâce à une exfoliation chimique douce. À intégrer progressivement dans la routine du soir.",
      "Smooths skin texture to the touch with gentle chemical exfoliation. Introduce gradually into an evening routine.",
    ),
    howToUse: L("Le soir, appliquer sur peau propre et sèche en évitant le contour des yeux. Ne pas rincer.", "In the evening, apply to clean, dry skin, avoiding the eye area. Do not rinse."),
    warnings: L(
      "Alerte coup de soleil : ce produit contient un acide alpha-hydroxylé (AHA) qui peut accroître la sensibilité de la peau au soleil. Utiliser un écran solaire et limiter l'exposition au soleil pendant l'utilisation et la semaine suivante. Éviter le contact avec les yeux.",
      "Sunburn alert: this product contains an alpha hydroxy acid (AHA) that may increase your skin's sensitivity to the sun. Use a sunscreen and limit sun exposure while using this product and for a week afterwards. Avoid contact with eyes.",
    ),
    ingredients: ["Aqua", "Lactic Acid", "Glycerin", "Sodium Hydroxide", "Panthenol", "Allantoin", "Sodium Benzoate"],
    skinTypes: ["normal", "combination", "oily"],
    concerns: ["exfoliation", "radiance"],
    visual: "bottle:sand",
    publishedAt: "2026-10-02T12:00:00Z",
    variants: [{ key: "100", name: ml(100), size: 100, unit: "ml", weightGrams: 150, ca: 3000, us: 2300 }],
  }),
  demoProduct({
    slug: "masque-argile-rose",
    brandId: "brand-swb-demo",
    categories: ["masques", "routine-peau-grasse", "routine-peau-mixte"],
    name: L("Masque argile rose", "Pink clay mask"),
    short: L("Un masque crémeux à l'argile, à poser 10 minutes.", "A creamy clay mask to leave on for 10 minutes."),
    description: L(
      "Mélange d'argiles blanche et rouge dans une base crémeuse. Laisse la peau nette et douce après le rinçage.",
      "A blend of white and red clays in a creamy base. Leaves skin clean-feeling and soft after rinsing.",
    ),
    howToUse: L("Une à deux fois par semaine, appliquer une couche uniforme, laisser poser 10 minutes puis rincer.", "Once or twice a week, apply an even layer, leave on for 10 minutes, then rinse."),
    ingredients: ["Aqua", "Kaolin", "Illite", "Glycerin", "Cetearyl Alcohol", "Rosa Canina Fruit Oil", "Phenoxyethanol"],
    skinTypes: ["oily", "combination"],
    concerns: ["cleansing"],
    visual: "jar:rose",
    publishedAt: "2026-09-20T12:00:00Z",
    variants: [{ key: "75", name: ml(75), size: 75, unit: "ml", weightGrams: 180, ca: 2800, us: 2100, processing: null }],
  }),
  demoProduct({
    slug: "contour-yeux-velours",
    brandId: "brand-nacre-demo",
    categories: ["contour-des-yeux"],
    name: L("Contour des yeux Velours", "Velours eye cream"),
    short: L("Une crème fine pour le contour de l'œil, applicateur embout métal.", "A fine eye-area cream with a metal-tip applicator."),
    description: L(
      "Texture légère pensée pour la zone délicate du contour de l'œil. L'embout métal procure une sensation de fraîcheur.",
      "A light texture designed for the delicate eye area. The metal tip feels cool on application.",
    ),
    howToUse: L("Tapoter une petite quantité autour de l'œil, matin et soir.", "Pat a small amount around the eye, morning and evening."),
    ingredients: ["Aqua", "Glycerin", "Caprylic/Capric Triglyceride", "Caffeine", "Sodium Hyaluronate", "Carbomer", "Phenoxyethanol"],
    skinTypes: ["all"],
    concerns: ["eye_area", "hydration"],
    visual: "tube:sand",
    publishedAt: "2026-09-12T12:00:00Z",
    variants: [{ key: "15", name: ml(15), size: 15, unit: "ml", weightGrams: 60, ca: 3200, us: 2500 }],
  }),
  demoProduct({
    slug: "lait-corps-rose-poudree",
    brandId: "brand-swb-demo",
    categories: ["lotions-corporelles", "soins-hydratants-corps"],
    name: L("Lait corps Rose poudrée", "Rose poudrée body lotion"),
    short: L("Un lait corporel fluide au parfum délicat.", "A fluid body lotion with a delicate scent."),
    description: L(
      "Pénètre rapidement pour un fini doux et non gras. Flacon pompe pratique.",
      "Absorbs quickly for a soft, non-greasy finish. Convenient pump bottle.",
    ),
    howToUse: L("Appliquer sur l'ensemble du corps après la douche.", "Apply all over the body after showering."),
    ingredients: ["Aqua", "Glycerin", "Helianthus Annuus Seed Oil", "Cetearyl Alcohol", "Parfum", "Tocopherol", "Phenoxyethanol", "Citronellol"],
    skinTypes: ["all"],
    concerns: ["body_care", "hydration"],
    visual: "pump:blush",
    publishedAt: "2026-11-14T12:00:00Z",
    variants: [{ key: "250", name: ml(250), size: 250, unit: "ml", weightGrams: 320, ca: 2600, us: 2000 }],
  }),
  demoProduct({
    slug: "beurre-corps-karite",
    brandId: "brand-nacre-demo",
    categories: ["beurres-corporels", "routine-peau-seche"],
    name: L("Beurre corporel karité", "Shea body butter"),
    short: L("Un beurre riche au karité pour les zones sèches.", "A rich shea butter for dry areas."),
    description: L(
      "Texture dense qui fond au contact de la peau. Idéal sur les coudes, genoux et pieds.",
      "A dense texture that melts on contact with skin. Ideal for elbows, knees and feet.",
    ),
    howToUse: L("Réchauffer une noisette entre les mains puis masser sur la peau.", "Warm a small amount between your hands, then massage into skin."),
    ingredients: ["Butyrospermum Parkii Butter", "Cocos Nucifera Oil", "Prunus Amygdalus Dulcis Oil", "Tocopherol"],
    skinTypes: ["dry", "normal"],
    concerns: ["nourishment", "body_care"],
    visual: "jar:sand",
    publishedAt: "2026-08-30T12:00:00Z",
    variants: [{ key: "200", name: ml(200), size: 200, unit: "ml", weightGrams: 280, ca: 3000, us: 2300 }],
  }),
  demoProduct({
    slug: "gommage-sucre-rose",
    brandId: "brand-swb-demo",
    categories: ["gommages", "soins-corps"],
    name: L("Gommage sucre & rose", "Sugar & rose body scrub"),
    short: L("Un gommage corps au sucre fin.", "A fine sugar body scrub."),
    description: L(
      "Les cristaux de sucre exfolient en douceur tandis que les huiles laissent un film confortable.",
      "Sugar crystals gently exfoliate while the oils leave a comfortable film.",
    ),
    howToUse: L("Sur peau humide, masser en mouvements circulaires puis rincer. 1 à 2 fois par semaine.", "On damp skin, massage in circular motions, then rinse. Once or twice a week."),
    ingredients: ["Sucrose", "Helianthus Annuus Seed Oil", "Prunus Amygdalus Dulcis Oil", "Parfum", "Tocopherol", "Geraniol"],
    skinTypes: ["all"],
    concerns: ["exfoliation", "body_care"],
    visual: "jar:blush",
    publishedAt: "2026-10-22T12:00:00Z",
    variants: [{ key: "200", name: L("200 g", "200 g"), size: 200, unit: "g", weightGrams: 300, ca: 2800, us: 2200 }],
  }),
  demoProduct({
    slug: "huile-corps-satinee",
    brandId: "brand-nacre-demo",
    categories: ["huiles-corporelles", "soins-hydratants-corps"],
    name: L("Huile corps satinée", "Satin body oil"),
    short: L("Une huile sèche au fini satiné.", "A dry oil with a satin finish."),
    description: L(
      "Mélange d'huiles végétales légères qui pénètre rapidement et laisse la peau satinée.",
      "A blend of light plant oils that absorbs quickly and leaves skin with a satin finish.",
    ),
    howToUse: L("Appliquer sur peau sèche ou légèrement humide.", "Apply to dry or slightly damp skin."),
    ingredients: ["Caprylic/Capric Triglyceride", "Simmondsia Chinensis Seed Oil", "Prunus Armeniaca Kernel Oil", "Tocopherol", "Parfum"],
    skinTypes: ["all"],
    concerns: ["nourishment", "body_care"],
    visual: "bottle:cream",
    publishedAt: "2026-08-18T12:00:00Z",
    variants: [
      { key: "100", name: ml(100), size: 100, unit: "ml", weightGrams: 170, ca: 3400, us: 2600, availability: "out_of_stock" },
    ],
  }),
  demoProduct({
    slug: "coffret-decouverte-hydratation",
    brandId: "brand-swb-demo",
    kind: "bundle",
    categories: ["coffrets-decouverte", "coffrets-cadeaux", "routines-completes", "routine-hydratation"],
    name: L("Coffret découverte Hydratation", "Hydration discovery set"),
    short: L("Nettoyant, sérum 15 ml et crème : une routine complète en coffret.", "Cleanser, 15 ml serum and cream: a complete routine in a box."),
    description: L(
      "Les trois étapes d'une routine hydratation réunies dans un coffret cadeau.",
      "The three steps of a hydration routine together in a gift box.",
    ),
    howToUse: L("Nettoyer, appliquer le sérum, puis la crème.", "Cleanse, apply the serum, then the cream."),
    ingredients: ["Voir la composition de chaque produit / See each product's ingredients"],
    skinTypes: ["dry", "normal"],
    concerns: ["hydration"],
    visual: "set:rose",
    publishedAt: "2026-11-16T12:00:00Z",
    variants: [{ key: "set", name: L("Coffret 3 produits", "3-piece set"), weightGrams: 480, ca: 6800, us: 5200 }],
    bundle: [
      { variantId: "demo-nettoyant-creme-douceur-150", quantity: 1 },
      { variantId: "demo-serum-rosee-hydratante-15", quantity: 1 },
      { variantId: "demo-creme-nuage-50", quantity: 1 },
    ],
    related: ["nettoyant-creme-douceur", "serum-rosee-hydratante", "creme-nuage"],
  }),
];

export const DEMO_CATALOG: CatalogData = {
  brands: DEMO_BRANDS,
  categories: DEMO_CATEGORIES,
  products: DEMO_PRODUCTS,
  productTypes: REFERENCE_PRODUCT_TYPES,
};
