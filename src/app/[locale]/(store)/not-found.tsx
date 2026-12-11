import { getTranslations } from "next-intl/server";
import { StatusScreen } from "@/components/common/status-screen";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

export default async function NotFound() {
  const t = await getTranslations();
  return (
    <StatusScreen code="404" title={t("errors.notFoundTitle")} text={t("errors.notFoundText")}>
      <Link href="/" className={buttonVariants()}>
        {t("common.backHome")}
      </Link>
      <Link href="/shop" className={buttonVariants({ variant: "outline" })}>
        {t("nav.shop")}
      </Link>
    </StatusScreen>
  );
}
