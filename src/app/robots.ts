import type { MetadataRoute } from "next";
import { getEnv } from "@/lib/env";

// Evaluated per request so a build reused in preview never allows indexing.
export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  const env = getEnv();
  if (env.appEnv !== "production") {
    // Development, test and preview must never be indexed.
    return { rules: [{ userAgent: "*", disallow: "/" }] };
  }
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/", "/fr/panier", "/en/cart", "/fr/paiement", "/en/checkout", "/fr/recherche", "/en/search"],
      },
    ],
    sitemap: `${env.siteUrl}/sitemap.xml`,
  };
}
