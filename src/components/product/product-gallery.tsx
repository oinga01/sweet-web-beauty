"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import type { Locale, ProductImage } from "@/lib/domain/types";
import { cn } from "@/lib/utils";
import { ProductMedia } from "./product-media";

export function ProductGallery({ images, locale, productId }: { images: ProductImage[]; locale: Locale; productId: string }) {
  const t = useTranslations();
  const [active, setActive] = useState(0);
  const current = images[active] ?? images[0];

  return (
    <div className="flex flex-col gap-4">
      <ProductMedia
        image={current}
        locale={locale}
        uid={`gallery-${productId}-${active}`}
        demoLabel={t("common.demoImage")}
        priority
        sizes="(min-width: 1024px) 50vw, 100vw"
        className="aspect-[4/5] rounded-3xl"
      />
      {images.length > 1 ? (
        <div className="flex gap-3">
          {images.map((image, index) => (
            <button
              key={`${image.url}-${index}`}
              type="button"
              onClick={() => setActive(index)}
              aria-label={t("product.showImage", { index: index + 1 })}
              aria-pressed={index === active}
              className={cn(
                "w-20 overflow-hidden rounded-xl ring-offset-2 ring-offset-cream transition-shadow",
                index === active ? "ring-2 ring-rose-deep" : "opacity-80 hover:opacity-100",
              )}
            >
              <ProductMedia image={{ ...image, isDemo: false }} locale={locale} uid={`thumb-${productId}-${index}`} demoLabel="" className="aspect-square" />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
