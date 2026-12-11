import type { getPathname } from "@/i18n/navigation";

/** A typed, localizable route: an internal pathname (with params/query when needed). */
export type AppHref = Parameters<typeof getPathname>[0]["href"];

export interface NavItem {
  key: string;
  label: string;
  href: AppHref;
}
