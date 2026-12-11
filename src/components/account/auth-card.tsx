import { Info } from "lucide-react";
import type { ReactNode } from "react";
import { Monogram } from "@/components/brand/logo";
import { Alert } from "@/components/ui/primitives";

/** Centered card used by the sign-in, sign-up, password and account pages. */
export function AuthCard({
  title,
  intro,
  notice,
  children,
}: {
  title: string;
  intro?: string;
  notice?: string;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-md px-4 py-14 sm:py-20">
      <div className="animate-fade-up rounded-3xl border border-border bg-white p-6 shadow-sm sm:p-8">
        <Monogram className="size-12" />
        <h1 className="mt-5 text-4xl text-cocoa">{title}</h1>
        {intro ? <p className="mt-2 text-sm text-muted-foreground">{intro}</p> : null}
        {notice ? (
          <Alert tone="warning" className="mt-5">
            <Info aria-hidden="true" />
            <p>{notice}</p>
          </Alert>
        ) : null}
        <div className="mt-6">{children}</div>
      </div>
    </div>
  );
}
