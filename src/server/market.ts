import "server-only";
import { cookies, headers } from "next/headers";
import type { Market } from "@/lib/domain/types";

export const MARKET_COOKIE = "swb_market";

export function parseMarket(value: string | undefined | null): Market | null {
  return value === "CA" || value === "US" ? value : null;
}

/** The customer's chosen market (cookie), else a best guess from the hosting geo header, else Canada. */
export async function getMarket(): Promise<Market> {
  const fromCookie = parseMarket((await cookies()).get(MARKET_COOKIE)?.value);
  if (fromCookie) return fromCookie;
  const country = (await headers()).get("x-vercel-ip-country");
  return country === "US" ? "US" : "CA";
}
