"use client";

import { AlertCircle, KeyRound, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Alert, Input, Label } from "@/components/ui/primitives";
import { useRouter } from "@/i18n/navigation";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";

// Admin double authentication (TOTP: Google Authenticator, Microsoft Authenticator,
// 1Password…). Once verified, the session reaches "aal2" and the database unlocks
// admin permissions.

function CodeForm({ onSubmit, pending }: { onSubmit: (code: string) => void; pending: boolean }) {
  const [code, setCode] = useState("");
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(code);
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="mfa-code">Code à 6 chiffres</Label>
        <Input
          id="mfa-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          required
          value={code}
          onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
          className="text-center text-xl tracking-[0.5em]"
        />
      </div>
      <Button type="submit" className="w-full" disabled={pending || code.length !== 6}>
        {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <KeyRound aria-hidden="true" />}
        Valider
      </Button>
    </form>
  );
}

function ErrorNote({ message }: { message: string }) {
  return (
    <Alert tone="warning" role="alert">
      <AlertCircle aria-hidden="true" />
      <p>{message}</p>
    </Alert>
  );
}

export function MfaEnroll() {
  const router = useRouter();
  const [enrollment, setEnrollment] = useState<{ factorId: string; qr: string; secret: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const supabase = getSupabaseBrowserClient();
      // Remove abandoned, never-verified attempts before starting a new one.
      const { data: factors } = await supabase.auth.mfa.listFactors();
      for (const factor of factors?.all ?? []) {
        if (factor.factor_type === "totp" && factor.status === "unverified") {
          await supabase.auth.mfa.unenroll({ factorId: factor.id });
        }
      }
      const { data, error: enrollError } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: `Sweet Web Beauty ${new Date().toISOString().slice(0, 16)}`,
      });
      if (cancelled) return;
      if (enrollError || !data) setError("Impossible de préparer la double authentification. Rechargez la page.");
      else setEnrollment({ factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function verify(code: string) {
    if (!enrollment) return;
    setPending(true);
    setError(null);
    const { error: verifyError } = await getSupabaseBrowserClient().auth.mfa.challengeAndVerify({
      factorId: enrollment.factorId,
      code,
    });
    setPending(false);
    if (verifyError) return setError("Code incorrect ou expiré. Réessayez avec le code affiché maintenant.");
    router.replace("/admin");
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
        <li>Ouvrez votre application d’authentification (Google Authenticator, Microsoft Authenticator, 1Password…).</li>
        <li>Scannez le code QR ci-dessous, ou saisissez la clé à la main.</li>
        <li>Entrez le code à 6 chiffres affiché par l’application.</li>
      </ol>
      {error ? <ErrorNote message={error} /> : null}
      {enrollment ? (
        <>
          <div className="flex justify-center rounded-2xl border border-border bg-white p-4">
            {/* QR code returned by Supabase as an SVG data URI. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={enrollment.qr} alt="Code QR de double authentification" className="size-48" />
          </div>
          <details className="text-sm">
            <summary className="cursor-pointer text-rose-deep">Saisir la clé à la main</summary>
            <p className="mt-2 rounded-xl bg-muted px-3 py-2 font-mono text-xs break-all select-all">{enrollment.secret}</p>
          </details>
          <CodeForm onSubmit={verify} pending={pending} />
        </>
      ) : !error ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Préparation…
        </p>
      ) : null}
    </div>
  );
}

export function MfaVerify() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function verify(code: string) {
    setPending(true);
    setError(null);
    const supabase = getSupabaseBrowserClient();
    const { data } = await supabase.auth.mfa.listFactors();
    const factor = (data?.totp ?? []).find((f) => f.status === "verified");
    if (!factor) {
      setPending(false);
      return setError("Aucune application d’authentification n’est enregistrée pour ce compte.");
    }
    const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
    setPending(false);
    if (verifyError) return setError("Code incorrect ou expiré. Réessayez avec le code affiché maintenant.");
    router.replace("/admin");
    router.refresh();
  }

  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">Entrez le code à 6 chiffres affiché par votre application d’authentification.</p>
      {error ? <ErrorNote message={error} /> : null}
      <CodeForm onSubmit={verify} pending={pending} />
    </div>
  );
}
