import { ExternalLink, LogOut, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ReturnRequestForm, SupportReplyForm } from "@/components/account/support-forms";
import { Container, PageHeader } from "@/components/common/page-parts";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/primitives";
import { Link, redirect } from "@/i18n/navigation";
import { formatMoney } from "@/lib/domain/money";
import type { Locale } from "@/lib/domain/types";
import { getMyOrders, getMySupportRequests, getReturnWindowDays } from "@/server/account/data";
import { signOut } from "@/server/actions/auth";
import { getCurrentUser, isAdminUser } from "@/server/auth";

type Props = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "auth" });
  return { title: t("accountTitle"), robots: { index: false, follow: false } };
}

const dateFormat = (locale: Locale) => new Intl.DateTimeFormat(locale === "fr" ? "fr-CA" : "en-CA", { dateStyle: "long", timeZone: "America/Toronto" });

export default async function AccountPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await getCurrentUser();
  if (!user) redirect({ href: "/login", locale });
  const windowDays = await getReturnWindowDays();
  const [t, ta, admin, orders, requests] = await Promise.all([
    getTranslations("auth"),
    getTranslations("account"),
    isAdminUser(),
    getMyOrders(windowDays),
    getMySupportRequests(),
  ]);
  const date = dateFormat(locale);

  return (
    <Container className="max-w-4xl">
      <PageHeader title={ta("title")} intro={t("signedInAs", { email: user!.email })} />
      <div className="mb-10 flex flex-wrap gap-3">
        {admin ? (
          <Link href="/admin" className={buttonVariants({ variant: "accent" })}>
            <ShieldCheck aria-hidden="true" />
            {t("adminLink")}
          </Link>
        ) : null}
        <form action={signOut}>
          <input type="hidden" name="locale" value={locale} />
          <Button type="submit" variant="outline">
            <LogOut aria-hidden="true" />
            {t("signOut")}
          </Button>
        </form>
      </div>

      <section aria-labelledby="orders-title" className="space-y-4">
        <h2 id="orders-title" className="text-3xl text-cocoa">
          {ta("ordersTitle")}
        </h2>
        <p className="text-sm text-muted-foreground">{ta("returnWindow", { days: windowDays })}</p>
        {orders.length === 0 ? (
          <p className="text-sm text-muted-foreground">{ta("noOrders")}</p>
        ) : (
          <ul className="space-y-4">
            {orders.map((order) => (
              <li key={order.id} className="rounded-3xl border border-border bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium text-cocoa">{ta("orderPlaced", { number: order.orderNumber, date: date.format(new Date(order.placedAt)) })}</p>
                  <Badge>{order.cancelled ? ta("cancelled") : ta(`status.${order.fulfillmentStatus}` as "status.shipped")}</Badge>
                </div>
                <ul className="mt-3 space-y-1 text-sm">
                  {order.items.map((item) => (
                    <li key={item.id} className="flex justify-between gap-3">
                      <span>
                        {item.name} — {item.variant} × {item.quantity}
                      </span>
                      <span className="tabular-nums">{formatMoney(item.lineTotalCents, order.currency, locale)}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-sm font-medium">
                  {ta("total", { amount: formatMoney(order.totalCents, order.currency, locale) })}
                  {order.refundedCents ? ` · ${ta("refunded", { amount: formatMoney(order.refundedCents, order.currency, locale) })}` : ""}
                </p>
                {order.shipments.map((s, i) =>
                  s.trackingNumber ? (
                    <p key={i} className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                      {ta("trackingNumber", { carrier: s.carrier ?? "", number: s.trackingNumber })}
                      {s.trackingUrl ? (
                        <a href={s.trackingUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-rose-deep underline underline-offset-4">
                          {ta("track")} <ExternalLink className="size-3" aria-hidden="true" />
                        </a>
                      ) : null}
                    </p>
                  ) : null,
                )}
                {order.returns.length ? (
                  <div className="mt-3 rounded-xl bg-cream p-3 text-sm">
                    <p className="font-medium">{ta("returnsTitle")}</p>
                    {order.returns.map((r) => (
                      <p key={r.id} className="mt-1">
                        {ta(`reasons.${r.reason}` as "reasons.other")} · {ta(`returnStatus.${r.status}` as "returnStatus.requested")}
                        {r.decisionNote ? ` — ${r.decisionNote}` : ""}
                      </p>
                    ))}
                  </div>
                ) : null}
                {order.returnable ? (
                  <details className="mt-3 rounded-2xl border border-border">
                    <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-cocoa">{ta("requestReturn")}</summary>
                    <div className="px-4 pb-4">
                      <ReturnRequestForm orderId={order.id} items={order.items} />
                    </div>
                  </details>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="support-title" className="mt-14 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="support-title" className="text-3xl text-cocoa">
            {ta("supportTitle")}
          </h2>
          <Link href="/contact" className={buttonVariants({ variant: "outline", size: "sm" })}>
            {ta("newRequest")}
          </Link>
        </div>
        {requests.length === 0 ? (
          <p className="text-sm text-muted-foreground">{ta("noSupport")}</p>
        ) : (
          <ul className="space-y-4">
            {requests.map((request) => (
              <li key={request.id} className="rounded-3xl border border-border bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium text-cocoa">
                    {request.subject} <span className="text-xs text-muted-foreground">· {request.reference}</span>
                  </p>
                  <Badge>{ta(`supportStatus.${request.status}` as "supportStatus.open")}</Badge>
                </div>
                <ol className="mt-3 space-y-2 text-sm">
                  {request.messages.map((message) => (
                    <li key={message.id} className={message.author === "staff" ? "rounded-xl bg-blush/40 p-3" : "rounded-xl bg-cream p-3"}>
                      <p className="text-xs font-medium text-muted-foreground">
                        {message.author === "staff" ? ta("staff") : ta("you")} · {date.format(new Date(message.createdAt))}
                      </p>
                      <p className="mt-1 whitespace-pre-line">{message.body}</p>
                    </li>
                  ))}
                </ol>
                {request.status !== "closed" ? <SupportReplyForm requestId={request.id} /> : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="privacy-title" className="mt-14 rounded-3xl border border-border bg-white p-5">
        <h2 id="privacy-title" className="text-2xl text-cocoa">
          {ta("privacyTitle")}
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">{ta("privacyText")}</p>
        <Link href="/privacy-request" className={buttonVariants({ variant: "outline", size: "sm", className: "mt-4" })}>
          {ta("privacyLink")}
        </Link>
      </section>
    </Container>
  );
}
