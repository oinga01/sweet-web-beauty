"use client";

import {
  BadgeDollarSign,
  ClipboardList,
  CreditCard,
  FolderTree,
  LayoutDashboard,
  Mail,
  LifeBuoy,
  Megaphone,
  Package,
  RotateCcw,
  ShieldCheck,
  Settings,
  Shapes,
  ShoppingBag,
  Tags,
  TrendingUp,
  Truck,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

type Item = { href: Parameters<typeof Link>[0]["href"] & string; label: string; icon: LucideIcon };

// Grouped menu: the groups' titles are shown on large screens; on small screens
// the items form one horizontal list.
const GROUPS: { title: string | null; items: Item[] }[] = [
  { title: null, items: [{ href: "/admin", label: "Tableau de bord", icon: LayoutDashboard }] },
  {
    title: "Catalogue",
    items: [
      { href: "/admin/produits", label: "Produits", icon: Package },
      { href: "/admin/prix", label: "Prix", icon: BadgeDollarSign },
      { href: "/admin/categories", label: "Catégories", icon: FolderTree },
      { href: "/admin/types-de-produits", label: "Types de produits", icon: Shapes },
      { href: "/admin/marques", label: "Marques", icon: Tags },
    ],
  },
  {
    title: "Ventes",
    items: [
      { href: "/admin/commandes", label: "Commandes", icon: ShoppingBag },
      { href: "/admin/transactions", label: "Transactions", icon: CreditCard },
      { href: "/admin/bons-de-commande", label: "Bons de commande", icon: ClipboardList },
      { href: "/admin/marges", label: "Marges", icon: TrendingUp },
    ],
  },
  {
    title: "Clientes",
    items: [
      { href: "/admin/clientes", label: "Clientes", icon: Users },
      { href: "/admin/support", label: "Support", icon: LifeBuoy },
      { href: "/admin/retours", label: "Retours", icon: RotateCcw },
      { href: "/admin/donnees-personnelles", label: "Données personnelles", icon: ShieldCheck },
      { href: "/admin/marketing", label: "Marketing", icon: Megaphone },
      { href: "/admin/courriels", label: "Courriels", icon: Mail },
    ],
  },
  {
    title: "Boutique",
    items: [
      { href: "/admin/fournisseurs", label: "Fournisseurs", icon: Truck },
      { href: "/admin/parametres", label: "Paramètres", icon: Settings },
    ],
  },
];

export function AdminNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Administration" className="overflow-x-auto px-3 pb-3 lg:overflow-y-auto lg:px-3 lg:pb-4">
      <ul className="flex gap-1 lg:flex-col">
        {GROUPS.map((group) => (
          <li key={group.title ?? "home"} className="contents lg:block">
            {group.title ? (
              <p className="hidden px-3 pt-4 pb-1 text-[10px] font-semibold tracking-[0.18em] text-muted-foreground uppercase lg:block">{group.title}</p>
            ) : null}
            <ul className="contents lg:flex lg:flex-col lg:gap-1">
              {group.items.map(({ href, label, icon: Icon }) => {
                const active = href === "/admin" ? pathname === "/admin" : pathname.startsWith(href);
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-3 rounded-xl px-3 py-2 text-sm whitespace-nowrap transition-colors",
                        active ? "bg-cocoa text-white" : "text-cocoa hover:bg-blush/60",
                      )}
                    >
                      <Icon className="size-4 shrink-0" aria-hidden="true" />
                      {label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ul>
    </nav>
  );
}
