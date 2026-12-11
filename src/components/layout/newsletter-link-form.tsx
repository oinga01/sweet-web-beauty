"use client";

import { CheckCircle2, CircleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import type { LinkActionState } from "@/server/actions/newsletter";

const initial: LinkActionState = { status: "idle" };

/** One deliberate click confirms (or cancels) the subscription: email scanners never do. */
export function NewsletterLinkForm({
  action,
  params,
  kind,
}: {
  action: (prev: LinkActionState, formData: FormData) => Promise<LinkActionState>;
  params: { id: string; exp?: string; sig: string };
  kind: "confirm" | "unsubscribe";
}) {
  const t = useTranslations("newsletterLinks");
  const [state, formAction, pending] = useActionState(action, initial);

  if (state.status !== "idle") {
    const ok = state.status === "done" || state.status === "already";
    return (
      <p role={ok ? "status" : "alert"} className={`flex items-start gap-2 text-sm ${ok ? "text-emerald-800" : "text-rose-deep"}`}>
        {ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> : <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />}
        {t(`${kind}.${state.status}`)}
      </p>
    );
  }
  return (
    <form action={formAction}>
      <input type="hidden" name="id" value={params.id} />
      {params.exp ? <input type="hidden" name="exp" value={params.exp} /> : null}
      <input type="hidden" name="sig" value={params.sig} />
      <Button type="submit" disabled={pending}>
        {t(`${kind}.button`)}
      </Button>
    </form>
  );
}
