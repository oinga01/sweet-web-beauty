"use client";

import { Menu } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Logo } from "@/components/brand/logo";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Link } from "@/i18n/navigation";
import type { Market } from "@/lib/domain/types";
import type { NavItem } from "./nav-items";
import { LocaleSwitcher, MarketSwitcher } from "./preference-switchers";

export function MobileNav({ items, market }: { items: NavItem[]; market: Market }) {
  const t = useTranslations("nav");
  const tc = useTranslations("common");
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        aria-label={t("openMenu")}
        className="inline-flex size-11 items-center justify-center rounded-full text-cocoa transition-colors hover:bg-blush/70 xl:hidden"
      >
        <Menu className="size-5" aria-hidden="true" />
      </SheetTrigger>
      <SheetContent side="left" closeLabel={tc("close")} className="overflow-y-auto px-6 pt-6 pb-10">
        <SheetTitle className="sr-only">{t("menu")}</SheetTitle>
        <Logo />
        <nav aria-label={t("mainLabel")} className="mt-6">
          <ul className="flex flex-col">
            {items.map((item) => (
              <li key={item.key} className="border-b border-border/70">
                <Link
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className="block py-4 font-display text-xl text-cocoa transition-colors hover:text-rose-deep"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-4 pt-6">
          <MarketSwitcher market={market} id="market-mobile" />
          <LocaleSwitcher />
        </div>
      </SheetContent>
    </Sheet>
  );
}
