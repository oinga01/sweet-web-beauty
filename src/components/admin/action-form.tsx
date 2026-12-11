"use client";

import { CheckCircle2, CircleAlert, Loader2 } from "lucide-react";
import { useActionState, useEffect, useRef, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { Button, type ButtonProps } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { AdminActionResult } from "@/server/actions/admin";

const initial: AdminActionResult = { ok: true, message: "" };

/**
 * Form bound to an admin server action. Submitted manually (not via the form
 * `action` prop) so React does not reset the fields after a failed validation.
 */
export function ActionForm({
  action,
  submitLabel,
  children,
  className,
  variant,
  size,
  confirmMessage,
  resetOnSuccess = false,
  inlineSubmit = false,
}: {
  action: (prev: AdminActionResult, formData: FormData) => Promise<AdminActionResult>;
  submitLabel: string;
  children?: ReactNode;
  className?: string;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  confirmMessage?: string;
  resetOnSuccess?: boolean;
  inlineSubmit?: boolean;
}) {
  const [state, formAction] = useActionState(action, initial);
  const [pending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const lastState = useRef(state);

  useEffect(() => {
    if (state === lastState.current || !state.message) return;
    lastState.current = state;
    if (state.ok) {
      toast.success(state.message);
      if (resetOnSuccess) formRef.current?.reset();
    }
  }, [state, resetOnSuccess]);

  return (
    <form
      ref={formRef}
      className={cn(inlineSubmit ? "flex flex-wrap items-end gap-3" : "space-y-4", className)}
      onSubmit={(event) => {
        event.preventDefault();
        if (confirmMessage && !window.confirm(confirmMessage)) return;
        const formData = new FormData(event.currentTarget);
        startTransition(() => formAction(formData));
      }}
    >
      {children}
      <div className={cn("flex flex-wrap items-center gap-3", inlineSubmit && "pb-0.5")}>
        <Button
          type="submit"
          variant={variant}
          size={size}
          disabled={pending}
          // Long labels wrap on a phone instead of pushing the page sideways.
          className={cn(
            "h-auto max-w-full text-center whitespace-normal",
            size === "sm" ? "min-h-9 py-2" : size === "lg" ? "min-h-13 py-3" : "min-h-11 py-2.5",
          )}
        >
          {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
          {submitLabel}
        </Button>
        {state.message && !pending ? (
          <p
            role={state.ok ? "status" : "alert"}
            className={cn("flex items-center gap-1.5 text-sm", state.ok ? "text-emerald-800" : "text-destructive")}
          >
            {state.ok ? <CheckCircle2 className="size-4" aria-hidden="true" /> : <CircleAlert className="size-4" aria-hidden="true" />}
            {state.message}
          </p>
        ) : null}
      </div>
    </form>
  );
}
