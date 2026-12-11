import { ExternalLink, LogOut } from "lucide-react";
import type { ReactNode } from "react";
import { Logo } from "@/components/brand/logo";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/lib/domain/types";
import { getEnv } from "@/lib/env";
import { signOut } from "@/server/actions/auth";
import { AdminNav } from "./admin-nav";

export function AdminShell({ email, locale, children }: { email: string; locale: Locale; children: ReactNode }) {
  const testData = getEnv().appEnv !== "production";
  return (
    <div className="lg:grid lg:min-h-dvh lg:grid-cols-[16rem_1fr]">
      <aside className="border-b border-border bg-white lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:border-r lg:border-b-0">
        <div className="flex items-center justify-between gap-3 px-5 py-4 lg:block">
          <Link href="/admin" aria-label="Tableau de bord">
            <Logo className="origin-left scale-90" />
          </Link>
          <p className="text-[10px] font-semibold tracking-[0.2em] text-rose-deep uppercase lg:mt-2">Administration</p>
        </div>
        <AdminNav />
        <div className="hidden space-y-3 border-t border-border px-5 py-4 text-xs lg:mt-auto lg:block">
          <p className="truncate text-muted-foreground" title={email}>
            {email}
          </p>
          <Link href="/" className="flex items-center gap-2 text-cocoa hover:text-rose-deep">
            <ExternalLink className="size-3.5" aria-hidden="true" /> Voir la boutique
          </Link>
          <form action={signOut}>
            <input type="hidden" name="locale" value={locale} />
            <button type="submit" className="flex items-center gap-2 text-cocoa hover:text-rose-deep">
              <LogOut className="size-3.5" aria-hidden="true" /> Se déconnecter
            </button>
          </form>
        </div>
      </aside>
      <main id="main" tabIndex={-1} className="min-w-0 px-4 py-8 outline-none sm:px-8">
        {testData ? (
          <p className="mb-6 rounded-xl bg-amber-100 px-4 py-2 text-xs font-medium text-amber-950">
            Environnement de développement (swb-dev) : données de démonstration et commandes de test, aucun paiement réel.
          </p>
        ) : null}
        {children}
      </main>
    </div>
  );
}

export function AdminPageHeader({ title, intro, actions }: { title: string; intro?: string; actions?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-4xl text-cocoa">{title}</h1>
        {intro ? <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{intro}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}
