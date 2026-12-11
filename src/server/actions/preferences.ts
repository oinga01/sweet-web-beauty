"use server";

import { cookies } from "next/headers";
import { getEnv } from "@/lib/env";
import { MARKET_COOKIE, parseMarket } from "@/server/market";

/** Stores the customer's market (country + currency). Validated server-side. */
export async function setMarket(value: unknown): Promise<{ ok: boolean }> {
  const market = parseMarket(typeof value === "string" ? value : null);
  if (!market) return { ok: false };
  (await cookies()).set(MARKET_COOKIE, market, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    httpOnly: true,
    secure: getEnv().siteUrl.startsWith("https://"),
  });
  return { ok: true };
}
