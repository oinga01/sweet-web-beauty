"use client";

import { Check, Info, Minus, Plus, ShoppingBag } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { cartActions } from "@/components/cart/cart-store";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/primitives";
import { useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

export interface PurchaseVariantView {
  id: string;
  name: string;
  price: string | null;
  sku: string;
  canAddToCart: boolean;
  canBuyNow: boolean;
  /** Sellable, waiting for the store to open: the buy button reads « Ouverture prochaine ». */
  comingSoon: boolean;
  /** Already-translated reasons why the variant cannot be bought. */
  reasons: string[];
}

export function ProductPurchase({
  productName,
  variants,
  currencyNote,
  maxQuantity,
}: {
  productName: string;
  variants: PurchaseVariantView[];
  currencyNote: string;
  maxQuantity: number;
}) {
  const t = useTranslations("product");
  const tp = useTranslations("purchase");
  const router = useRouter();
  const [variantId, setVariantId] = useState(variants[0]?.id ?? "");
  const [quantity, setQuantity] = useState(1);
  const [justAdded, setJustAdded] = useState(false);
  const variant = variants.find((v) => v.id === variantId) ?? variants[0];

  if (!variant) return null;

  const add = () => {
    cartActions.add(variant.id, quantity);
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 2000);
    toast.success(t("addedToast", { name: productName }), {
      action: { label: t("viewCart"), onClick: () => router.push("/cart") },
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-3xl text-cocoa">{variant.price ?? "—"}</p>
        <p className="mt-1 text-xs text-muted-foreground">{currencyNote}</p>
      </div>

      {variants.length > 1 ? (
        <fieldset>
          <legend className="text-xs font-semibold tracking-[0.14em] text-cocoa uppercase">{t("format")}</legend>
          <div className="mt-3 flex flex-wrap gap-2">
            {variants.map((option) => (
              <label
                key={option.id}
                className={cn(
                  "cursor-pointer rounded-full border px-4 py-2 text-sm transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-rose-deep",
                  option.id === variant.id ? "border-cocoa bg-cocoa text-white" : "border-cocoa/20 bg-white hover:border-cocoa/50",
                )}
              >
                <input
                  type="radio"
                  name="variant"
                  value={option.id}
                  checked={option.id === variant.id}
                  onChange={() => setVariantId(option.id)}
                  className="sr-only"
                />
                {option.name}
                {option.price ? <span className="ml-2 opacity-75">{option.price}</span> : null}
              </label>
            ))}
          </div>
        </fieldset>
      ) : (
        <p className="text-sm text-muted-foreground">
          {t("format")} : {variant.name}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center rounded-full border border-cocoa/20 bg-white" role="group" aria-label={t("quantity")}>
          <button
            type="button"
            onClick={() => setQuantity((q) => Math.max(1, q - 1))}
            disabled={quantity <= 1}
            aria-label={t("decrease")}
            className="flex size-11 items-center justify-center rounded-full disabled:opacity-40"
          >
            <Minus className="size-4" aria-hidden="true" />
          </button>
          <output aria-live="polite" className="w-8 text-center text-sm font-medium">
            {quantity}
          </output>
          <button
            type="button"
            onClick={() => setQuantity((q) => Math.min(maxQuantity, q + 1))}
            disabled={quantity >= maxQuantity}
            aria-label={t("increase")}
            className="flex size-11 items-center justify-center rounded-full disabled:opacity-40"
          >
            <Plus className="size-4" aria-hidden="true" />
          </button>
        </div>
        <Button onClick={add} disabled={!variant.canAddToCart} className="min-w-48 flex-1">
          {justAdded ? <Check aria-hidden="true" /> : <ShoppingBag aria-hidden="true" />}
          {justAdded ? t("added") : t("addToCart")}
        </Button>
      </div>
      <Button
        variant="outline"
        className="w-full"
        disabled={!variant.canBuyNow}
        onClick={() => {
          cartActions.add(variant.id, quantity);
          router.push("/checkout");
        }}
      >
        {variant.comingSoon ? t("comingSoon") : t("buyNow")}
      </Button>

      {variant.reasons.length > 0 ? (
        <Alert tone="warning">
          <Info aria-hidden="true" />
          <div>
            <p className="font-medium">{tp("title")}</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {variant.reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          </div>
        </Alert>
      ) : null}
      <p className="text-xs text-muted-foreground">
        {t("sku")} : {variant.sku}
      </p>
    </div>
  );
}
