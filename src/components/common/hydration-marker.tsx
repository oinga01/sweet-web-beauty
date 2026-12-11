"use client";

import { useEffect } from "react";

/** Marks <html data-hydrated="true"> once React is interactive (used by end-to-end tests). */
export function HydrationMarker() {
  useEffect(() => {
    document.documentElement.dataset.hydrated = "true";
  }, []);
  return null;
}
