import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import type { AppHref } from "@/components/layout/nav-items";

export function Container({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("mx-auto w-full max-w-7xl px-4 sm:px-6", className)}>{children}</div>;
}

export function PageHeader({
  eyebrow,
  title,
  intro,
  children,
}: {
  eyebrow?: string;
  title: string;
  intro?: string;
  children?: ReactNode;
}) {
  return (
    <div className="animate-fade-up py-10 sm:py-14">
      {eyebrow ? (
        <p className="text-xs font-semibold tracking-[0.2em] text-rose-deep uppercase">{eyebrow}</p>
      ) : null}
      <h1 className="mt-2 text-4xl text-cocoa sm:text-5xl">{title}</h1>
      {intro ? <p className="mt-3 max-w-2xl text-base text-muted-foreground">{intro}</p> : null}
      {children}
    </div>
  );
}

export function Breadcrumbs({ label, items }: { label: string; items: { label: string; href?: AppHref }[] }) {
  return (
    <nav aria-label={label} className="pt-6 text-xs text-muted-foreground">
      <ol className="flex flex-wrap items-center gap-1.5">
        {items.map((item, index) => (
          <li key={index} className="flex items-center gap-1.5">
            {index > 0 ? <ChevronRight className="size-3" aria-hidden="true" /> : null}
            {item.href ? (
              <Link href={item.href} className="hover:text-rose-deep">
                {item.label}
              </Link>
            ) : (
              <span aria-current="page" className="text-cocoa">
                {item.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function EmptyState({
  icon,
  title,
  text,
  action,
}: {
  icon: ReactNode;
  title: string;
  text?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center rounded-3xl border border-dashed border-rose/40 bg-white/60 px-6 py-16 text-center">
      <div className="flex size-16 items-center justify-center rounded-full bg-blush text-rose-deep [&_svg]:size-7">
        {icon}
      </div>
      <h2 className="mt-5 text-2xl text-cocoa">{title}</h2>
      {text ? <p className="mt-2 max-w-md text-sm text-muted-foreground">{text}</p> : null}
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  );
}

export function DemoBanner({ text }: { text: string }) {
  return (
    <div role="note" className="bg-amber-100 px-4 py-2 text-center text-xs font-medium text-amber-950">
      {text}
    </div>
  );
}
