"use client";

import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { StatusScreen } from "@/components/common/status-screen";
import { Button, buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations();
  useEffect(() => {
    // Phase 9: report to the error monitoring service (never log personal data).
    console.error(error.digest ?? error.message);
  }, [error]);

  return (
    <StatusScreen code="500" title={t("errors.errorTitle")} text={t("errors.errorText")}>
      <Button onClick={reset}>{t("errors.retry")}</Button>
      <Link href="/" className={buttonVariants({ variant: "outline" })}>
        {t("common.backHome")}
      </Link>
    </StatusScreen>
  );
}
