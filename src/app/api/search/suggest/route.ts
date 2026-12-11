import { NextResponse, type NextRequest } from "next/server";
import { searchSuggestions } from "@/lib/catalog/query";
import { formatMoney } from "@/lib/domain/money";
import { MARKET_CURRENCY } from "@/lib/domain/types";
import { getCatalogIndex } from "@/server/catalog";
import { getMarket } from "@/server/market";
import { minPriceCents } from "@/lib/catalog/query";

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q")?.trim() ?? "";
  const locale = request.nextUrl.searchParams.get("locale") === "en" ? "en" : "fr";
  if (q.length > 100) return NextResponse.json({ error: "query_too_long" }, { status: 400 });

  const [index, market] = await Promise.all([getCatalogIndex(), getMarket()]);
  const items = searchSuggestions(index.data, q, market, locale).map((product) => {
    const price = minPriceCents(product, market);
    return {
      slug: product.slug,
      name: product.name[locale],
      brand: index.brandsById.get(product.brandId)?.name ?? "",
      price: price === null ? null : formatMoney(price, MARKET_CURRENCY[market], locale),
      image: product.images[0]?.url ?? null,
    };
  });

  return NextResponse.json({ items }, { headers: { "Cache-Control": "private, no-store" } });
}
