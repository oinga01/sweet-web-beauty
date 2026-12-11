import type { ReactNode } from "react";
import { Monogram } from "@/components/brand/logo";

/** Full-width message used by technical pages (404, error, maintenance, access denied). */
export function StatusScreen({
  code,
  title,
  text,
  children,
}: {
  code?: string;
  title: string;
  text: string;
  children?: ReactNode;
}) {
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-6 py-20 text-center">
      <Monogram className="size-16" />
      {code ? <p className="mt-6 text-xs font-semibold tracking-[0.3em] text-rose-deep">{code}</p> : null}
      <h1 className="mt-3 text-4xl text-cocoa sm:text-5xl">{title}</h1>
      <p className="mt-4 text-muted-foreground">{text}</p>
      {children ? <div className="mt-8 flex flex-wrap justify-center gap-3">{children}</div> : null}
    </div>
  );
}
