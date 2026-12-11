import "server-only";
import { cache } from "react";
import { DEMO_SHIPPING_ZONES, DEMO_TAX_RULES } from "@/lib/catalog/demo-settings";
import {
  demoCatalogRepository,
  emptyCatalogRepository,
  indexCatalog,
  type CatalogIndex,
  type CatalogRepository,
} from "@/lib/catalog/repository";
import { DEFAULT_CANADIAN_TAX_RULES } from "@/lib/domain/default-tax-rules";
import { normalizePromotionCode, type Promotion } from "@/lib/domain/promotions";
import type { StoreStatus } from "@/lib/domain/purchasability";
import type { ShippingZone } from "@/lib/domain/shipping";
import type { TaxRule } from "@/lib/domain/tax";
import { getEnv } from "@/lib/env";
import {
  loadPromotions,
  loadShippingZones,
  loadStoreSettings,
  loadTaxRules,
  supabaseCatalogRepository,
  type StoreSettingsRow,
} from "./supabase-catalog";

function repository(): CatalogRepository {
  const env = getEnv();
  // The real database wins as soon as Supabase is configured.
  if (env.supabase.configured) return supabaseCatalogRepository;
  // Demo data is only reachable outside production (enforced in parseServerEnv).
  if (env.demoMode) return demoCatalogRepository;
  return emptyCatalogRepository;
}

export const getCatalogIndex = cache(async (): Promise<CatalogIndex> => indexCatalog(await repository().load()));

export const getPopularProductIds = cache(async (): Promise<string[]> => repository().popularProductIds(48));

const DEFAULT_STORE_SETTINGS: StoreSettingsRow = {
  salesEnabled: false,
  maintenance: false,
  storeName: "Sweet Web Beauty",
  logoUrl: null,
  announcement: { fr: null, en: null },
};

/** Store settings edited in the admin (one read per request). */
const getStoreSettings = cache(async (): Promise<StoreSettingsRow> =>
  getEnv().supabase.configured ? loadStoreSettings() : DEFAULT_STORE_SETTINGS,
);

/** Name, uploaded logo and announcement banner shown in the storefront chrome. */
export const getStoreBranding = cache(async () => {
  // Cosmetic only: a database hiccup must never take the whole storefront down.
  const { storeName, logoUrl, announcement } = await getStoreSettings().catch(() => DEFAULT_STORE_SETTINGS);
  return { storeName, logoUrl, announcement };
});

export const getStoreStatus = cache(async (): Promise<StoreStatus> => {
  const env = getEnv();
  // Without a database, sales stay closed.
  const settings = await getStoreSettings();
  return {
    // TEST_CHECKOUT (development + Stripe test keys only) lets fake-card orders through while real sales stay closed.
    salesEnabled: settings.salesEnabled || env.payments.testCheckout,
    paymentsMode: env.payments.mode,
    maintenance: env.maintenance || settings.maintenance,
    demoMode: env.demoMode,
  };
});

export interface CommerceSettings {
  taxRules: TaxRule[];
  shippingZones: ShippingZone[];
  promotions: Promotion[];
}

export const getCommerceSettings = cache(async (): Promise<CommerceSettings> => {
  const env = getEnv();
  if (env.supabase.configured) {
    // Only automatic promotions here: code promotions stay private until typed.
    const [taxRules, shippingZones, promotions] = await Promise.all([loadTaxRules(), loadShippingZones(), loadPromotions(null)]);
    return { taxRules, shippingZones, promotions };
  }
  if (env.demoMode) {
    // No demo promotions: promotions are only ever real, dated offers.
    return { taxRules: DEMO_TAX_RULES, shippingZones: DEMO_SHIPPING_ZONES, promotions: [] };
  }
  return { taxRules: DEFAULT_CANADIAN_TAX_RULES, shippingZones: [], promotions: [] };
});

/** Automatic promotions plus the one matching the code typed by the customer. */
export async function getPromotionsForCode(code: string | null): Promise<Promotion[]> {
  const wanted = code ? normalizePromotionCode(code) : "";
  if (!wanted || !getEnv().supabase.configured) return (await getCommerceSettings()).promotions;
  return loadPromotions(wanted);
}
