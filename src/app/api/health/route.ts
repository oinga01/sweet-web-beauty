import { NextResponse } from "next/server";

// Uptime probe. Exposes no configuration details.
export function GET() {
  return NextResponse.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
}
