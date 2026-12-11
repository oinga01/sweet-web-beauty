import * as LabelPrimitive from "@radix-ui/react-label";
import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";
import { cn } from "@/lib/utils";

export function Input({ className, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      data-slot="input"
      className={cn(
        "h-11 w-full min-w-0 rounded-xl border border-input bg-white px-4 text-base text-foreground shadow-xs transition-colors placeholder:text-muted-foreground/80 focus-visible:border-rose-deep focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-rose-deep/30 disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-destructive md:text-sm",
        className,
      )}
      {...props}
    />
  );
}

export function Select({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <select
      data-slot="select"
      className={cn(
        "h-11 w-full rounded-xl border border-input bg-white px-3 text-base text-foreground shadow-xs focus-visible:border-rose-deep focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-rose-deep/30 md:text-sm",
        className,
      )}
      {...props}
    />
  );
}

export function Label({ className, ...props }: React.ComponentProps<typeof LabelPrimitive.Root>) {
  return (
    <LabelPrimitive.Root
      data-slot="label"
      className={cn("text-sm font-medium text-foreground select-none", className)}
      {...props}
    />
  );
}

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em]",
  {
    variants: {
      variant: {
        default: "bg-cocoa text-white",
        soft: "bg-blush text-cocoa",
        outline: "border border-cocoa/25 bg-white/80 text-cocoa",
        demo: "bg-amber-100 text-amber-900 ring-1 ring-amber-300",
        muted: "bg-muted text-muted-foreground",
      },
    },
    defaultVariants: { variant: "soft" },
  },
);

export function Badge({
  className,
  variant,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden="true"
      className={cn("animate-shimmer rounded-xl bg-sand/70", className)}
      {...props}
    />
  );
}

export function Separator({ className, ...props }: React.ComponentProps<"hr">) {
  return <hr className={cn("border-0 border-t border-border", className)} {...props} />;
}

export function Alert({
  className,
  tone = "info",
  ...props
}: React.ComponentProps<"div"> & { tone?: "info" | "warning" | "demo" }) {
  return (
    <div
      role="note"
      className={cn(
        "flex gap-3 rounded-2xl border px-4 py-3 text-sm leading-relaxed [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0",
        tone === "info" && "border-border bg-white/70 text-foreground",
        tone === "warning" && "border-rose/40 bg-blush/50 text-cocoa",
        tone === "demo" && "border-amber-300 bg-amber-50 text-amber-950",
        className,
      )}
      {...props}
    />
  );
}
