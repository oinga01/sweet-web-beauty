"use client";

import { useEffect } from "react";
import { useRouter } from "@/i18n/navigation";
import { clearCartAfterPayment } from "./checkout-form";

/** Empties the cart once the payment is confirmed (only identifiers were stored). */
export function ClearCartOnPaid() {
  useEffect(() => {
    clearCartAfterPayment();
  }, []);
  return null;
}

/** While Stripe has not confirmed yet, re-checks a few times. */
export function RefreshWhilePending({ everySeconds = 4, maxTimes = 15 }: { everySeconds?: number; maxTimes?: number }) {
  const router = useRouter();
  useEffect(() => {
    let count = 0;
    const timer = window.setInterval(() => {
      count += 1;
      if (count > maxTimes) window.clearInterval(timer);
      else router.refresh();
    }, everySeconds * 1000);
    return () => window.clearInterval(timer);
  }, [router, everySeconds, maxTimes]);
  return null;
}
