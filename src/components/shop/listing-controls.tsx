"use client";

import { SlidersHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

/** Native <select> that submits its form on change (the form also works without JavaScript). */
export function AutoSubmitSelect(props: React.ComponentProps<"select">) {
  return (
    <select
      {...props}
      onChange={(event) => {
        props.onChange?.(event);
        event.currentTarget.form?.requestSubmit();
      }}
    />
  );
}

export function MobileFilters({ children }: { children: ReactNode }) {
  const t = useTranslations("shop");
  const tc = useTranslations("common");
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="outline" size="sm" className="lg:hidden">
          <SlidersHorizontal aria-hidden="true" />
          {t("showFilters")}
        </Button>
      </SheetTrigger>
      <SheetContent side="left" closeLabel={tc("close")} className="overflow-y-auto px-6 pt-6 pb-10">
        <SheetTitle className="font-display text-2xl">{t("filters")}</SheetTitle>
        {children}
      </SheetContent>
    </Sheet>
  );
}
