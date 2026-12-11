"use client";

import { ShoppingBag } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCart } from "@/components/cart/cart-store";
import { Link } from "@/i18n/navigation";

export function CartButton() {
  const t = useTranslations("header");
  const { count } = useCart();
  return (
    <Link
      href="/cart"
      aria-label={t("cartCount", { count })}
      className="relative inline-flex size-11 items-center justify-center rounded-full text-cocoa transition-colors hover:bg-blush/70"
    >
      <ShoppingBag className="size-5" aria-hidden="true" />
      {count > 0 ? (
        <span
          aria-hidden="true"
          className="absolute top-1 right-1 flex min-w-5 items-center justify-center rounded-full bg-rose-deep px-1 text-[10px] leading-5 font-semibold text-white"
        >
          {count > 99 ? "99+" : count}
        </span>
      ) : null}
    </Link>
  );
}
