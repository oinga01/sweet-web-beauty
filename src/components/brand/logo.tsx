import { cn } from "@/lib/utils";

/** Provisional monogram. Replaceable by a logo uploaded in the admin (store_settings.logo_url). */
export function Monogram({ className, title }: { className?: string; title?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      className={cn("size-10", className)}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <circle cx="24" cy="24" r="22.5" fill="var(--blush)" stroke="var(--rose-deep)" strokeWidth="1.2" />
      <circle cx="24" cy="24" r="18.5" fill="none" stroke="var(--rose)" strokeWidth="0.6" strokeDasharray="1.5 2.5" />
      <text
        x="24"
        y="31.5"
        textAnchor="middle"
        fontSize="24"
        fontStyle="italic"
        fill="var(--cocoa)"
        style={{ fontFamily: "var(--font-cormorant), Georgia, serif" }}
      >
        S
      </text>
    </svg>
  );
}

export function Logo({
  variant = "horizontal",
  className,
  src,
  name = "Sweet Web Beauty",
}: {
  variant?: "horizontal" | "compact";
  className?: string;
  src?: string | null;
  name?: string;
}) {
  if (src) {
    // Uploaded logo (admin). Plain <img> keeps any format (SVG included) without the image optimizer.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt={name} className={cn("h-10 w-auto", className)} />;
  }
  if (variant === "compact") return <Monogram className={className} title={name} />;
  return (
    <span className={cn("inline-flex items-center gap-3", className)}>
      <Monogram />
      <span className="flex flex-col leading-none whitespace-nowrap">
        <span className="font-display text-[1.35rem] tracking-[0.18em] text-cocoa uppercase">Sweet Web</span>
        <span className="mt-1 text-[0.62rem] font-medium tracking-[0.55em] text-rose-deep uppercase">Beauty</span>
      </span>
      <span className="sr-only">{name}</span>
    </span>
  );
}
