"use client";

import { Search } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Link, useRouter } from "@/i18n/navigation";
import { DemoVisual } from "@/components/product/demo-visual";

interface Suggestion {
  slug: string;
  name: string;
  brand: string;
  price: string | null;
  image: string | null;
}

export function SearchDialog() {
  const t = useTranslations("search");
  const tc = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{ query: string; items: Suggestion[] } | null>(null);

  const trimmed = query.trim();

  useEffect(() => {
    if (trimmed.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/search/suggest?q=${encodeURIComponent(trimmed)}&locale=${locale}`, {
          signal: controller.signal,
        });
        if (response.ok) setResults({ query: trimmed, items: (await response.json()).items as Suggestion[] });
      } catch {
        // Aborted or offline: keep the previous suggestions.
      }
    }, 180);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [trimmed, locale]);

  const items = trimmed.length >= 2 && results ? results.items : [];

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        aria-label={t("label")}
        className="inline-flex size-11 items-center justify-center rounded-full text-cocoa transition-colors hover:bg-blush/70"
      >
        <Search className="size-5" aria-hidden="true" />
      </SheetTrigger>
      <SheetContent side="top" closeLabel={tc("close")} className="px-4 pt-6 pb-8 sm:px-8">
        <div className="mx-auto w-full max-w-3xl">
          <SheetTitle className="font-display text-2xl">{t("title")}</SheetTitle>
          <SheetDescription className="mt-1 text-sm text-muted-foreground">{t("promptHint")}</SheetDescription>
          <form
            role="search"
            className="mt-5"
            onSubmit={(event) => {
              event.preventDefault();
              if (trimmed.length < 2) return;
              setOpen(false);
              router.push({ pathname: "/search", query: { q: trimmed } });
            }}
          >
            <label htmlFor="site-search" className="sr-only">
              {t("label")}
            </label>
            <div className="flex items-center gap-3 rounded-full border border-input bg-white px-5 focus-within:border-rose-deep">
              <Search className="size-5 text-muted-foreground" aria-hidden="true" />
              <input
                id="site-search"
                type="search"
                autoComplete="off"
                autoFocus
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t("placeholder")}
                maxLength={100}
                className="h-12 w-full bg-transparent text-base outline-none placeholder:text-muted-foreground/80"
                aria-controls="search-suggestions"
              />
            </div>
          </form>

          <div id="search-suggestions" aria-live="polite" className="mt-4">
            {trimmed.length >= 2 && results?.query === trimmed && items.length === 0 ? (
              <p className="px-2 text-sm text-muted-foreground">{t("noSuggestions")}</p>
            ) : null}
            {items.length > 0 ? (
              <>
                <p className="px-2 text-xs font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                  {t("suggestions")}
                </p>
                <ul className="mt-2 divide-y divide-border rounded-2xl border bg-white">
                  {items.map((item) => (
                    <li key={item.slug}>
                      <Link
                        href={{ pathname: "/products/[slug]", params: { slug: item.slug } }}
                        onClick={() => setOpen(false)}
                        className="flex items-center gap-4 px-4 py-3 transition-colors hover:bg-blush/40"
                      >
                        <span className="size-12 shrink-0 overflow-hidden rounded-lg bg-sand/40">
                          {item.image?.startsWith("demo:") ? <DemoVisual spec={item.image} uid={`s-${item.slug}`} /> : null}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{item.name}</span>
                          <span className="block truncate text-xs text-muted-foreground">{item.brand}</span>
                        </span>
                        {item.price ? <span className="text-sm">{item.price}</span> : null}
                      </Link>
                    </li>
                  ))}
                </ul>
                <Link
                  href={{ pathname: "/search", query: { q: trimmed } }}
                  onClick={() => setOpen(false)}
                  className="mt-3 inline-block px-2 text-sm font-medium text-rose-deep underline-offset-4 hover:underline"
                >
                  {t("seeAll", { query: trimmed })}
                </Link>
              </>
            ) : null}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
