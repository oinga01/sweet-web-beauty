import type { ReactNode } from "react";
import "./globals.css";

// The <html> and <body> tags are rendered by app/[locale]/layout.tsx so that
// `lang` always matches the page language.
export default function RootLayout({ children }: { children: ReactNode }) {
  return children;
}
