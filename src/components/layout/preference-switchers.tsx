"use client";

import { useLocale, useTranslations } from "next-intl";
import { useParams } from "next/navigation";
import { useTransition } from "react";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import type { Market } from "@/lib/domain/types";
import { cn } from "@/lib/utils";
import { setMarket } from "@/server/actions/preferences";

export function MarketSwitcher({ market, className, id }: { market: Market; className?: string; id: string }) {
  const t = useTranslations("market");
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <div className={cn("flex items-center gap-2", className)}>
      <label htmlFor={id} className="sr-only">
        {t("label")}
      </label>
      <select
        id={id}
        value={market}
        disabled={pending}
        aria-busy={pending}
        onChange={(event) => {
          const next = event.target.value;
          startTransition(async () => {
            await setMarket(next);
            router.refresh();
          });
        }}
        className="h-8 cursor-pointer rounded-full border border-cocoa/15 bg-white/70 px-3 text-xs font-medium text-cocoa focus-visible:outline-2 focus-visible:outline-rose-deep"
      >
        <option value="CA">{t("CA")}</option>
        <option value="US">{t("US")}</option>
      </select>
    </div>
  );
}

/** Real links (they work before hydration and without JavaScript) to the same page in each language. */
export function LocaleSwitcher({ className }: { className?: string }) {
  const t = useTranslations("locale");
  const locale = useLocale();
  const pathname = usePathname();
  const params = useParams();

  return (
    <div role="group" aria-label={t("label")} className={cn("flex items-center gap-1 text-xs", className)}>
      {(["fr", "en"] as const).map((target) =>
        target === locale ? (
          <span
            key={target}
            lang={target}
            aria-current="true"
            aria-label={t(target)}
            className="rounded-full bg-cocoa px-2.5 py-1 font-medium tracking-wider text-white uppercase"
          >
            <span aria-hidden="true">{target}</span>
          </span>
        ) : (
          <Link
            key={target}
            // Same internal route (and dynamic params) in the other language.
            href={{ pathname, params } as never}
            locale={target}
            lang={target}
            hrefLang={target}
            aria-label={t(target)}
            className="rounded-full px-2.5 py-1 font-medium tracking-wider text-cocoa uppercase transition-colors hover:bg-white/70"
          >
            <span aria-hidden="true">{target}</span>
          </Link>
        ),
      )}
    </div>
  );
}
