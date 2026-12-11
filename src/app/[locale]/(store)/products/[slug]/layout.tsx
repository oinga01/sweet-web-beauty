import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { getCatalogIndex } from "@/server/catalog";

/**
 * An unknown or unpublished product must answer a real 404. Checked here, above the
 * loading skeleton: once that skeleton has been sent, a "not found" thrown by the page
 * would keep the 200 status (soft 404). The catalogue is cached for the request.
 */
export default async function ProductLayout({ children, params }: { children: ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const product = (await getCatalogIndex()).productsBySlug.get(slug);
  if (!product || product.status !== "published") notFound();
  return children;
}
