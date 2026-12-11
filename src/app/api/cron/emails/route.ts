import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getEnv } from "@/lib/env";
import { processEmailQueue } from "@/server/email/queue";

// Scheduled sending of queued emails (e.g. a Render cron job every 5 minutes).
// Protected by CRON_SECRET; sends at most 20 emails per call.
function authorized(request: Request): boolean {
  const secret = getEnv().cronSecret;
  const given = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!secret || given.length !== secret.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(secret));
}

async function run(request: Request) {
  if (!getEnv().cronSecret) return NextResponse.json({ error: "not_configured" }, { status: 503 });
  if (!authorized(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const result = await processEmailQueue({ limit: 20 });
  return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
}

export const GET = run;
export const POST = run;
