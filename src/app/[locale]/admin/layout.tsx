import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: { default: "Administration", template: "%s · Admin Sweet Web Beauty" },
  robots: { index: false, follow: false },
};

/** The admin area has its own chrome (no storefront header or footer). */
export default function AdminRootLayout({ children }: { children: ReactNode }) {
  return <div className="min-h-dvh bg-[#FBF5F1]">{children}</div>;
}
