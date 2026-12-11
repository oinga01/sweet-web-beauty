import type { ReactNode } from "react";
import { Logo } from "@/components/brand/logo";
import { Link } from "@/i18n/navigation";

/** Centered card for the admin sign-in steps (MFA enrollment and verification). */
export function AdminCard({ title, intro, children }: { title: string; intro?: string; children: ReactNode }) {
  return (
    <main id="main" tabIndex={-1} className="mx-auto w-full max-w-md px-4 py-12 outline-none">
      <Link href="/" className="inline-block">
        <Logo />
      </Link>
      <div className="mt-8 rounded-3xl border border-border bg-white p-6 shadow-sm sm:p-8">
        <p className="text-xs font-semibold tracking-[0.2em] text-rose-deep uppercase">Administration</p>
        <h1 className="mt-2 text-3xl text-cocoa">{title}</h1>
        {intro ? <p className="mt-2 text-sm text-muted-foreground">{intro}</p> : null}
        <div className="mt-6">{children}</div>
      </div>
    </main>
  );
}
