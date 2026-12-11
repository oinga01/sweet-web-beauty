"use client";

import { useSyncExternalStore } from "react";

// Guest cart kept in the browser. It only stores identifiers and quantities:
// prices, taxes and availability are always recomputed by the server.

export interface CartLine {
  variantId: string;
  quantity: number;
}

const STORAGE_KEY = "swb_cart_v1";
const MAX_QUANTITY = 10;
const MAX_LINES = 50;
const EMPTY: CartLine[] = [];

let cache: CartLine[] | null = null;
const listeners = new Set<() => void>();

function sanitize(value: unknown): CartLine[] {
  if (!Array.isArray(value)) return EMPTY;
  const lines: CartLine[] = [];
  for (const item of value) {
    if (
      item &&
      typeof item === "object" &&
      typeof (item as CartLine).variantId === "string" &&
      (item as CartLine).variantId.length > 0 &&
      (item as CartLine).variantId.length <= 100 &&
      Number.isInteger((item as CartLine).quantity) &&
      (item as CartLine).quantity > 0
    ) {
      lines.push({ variantId: (item as CartLine).variantId, quantity: Math.min((item as CartLine).quantity, MAX_QUANTITY) });
    }
  }
  return lines.slice(0, MAX_LINES);
}

function read(): CartLine[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? sanitize(JSON.parse(raw)) : EMPTY;
  } catch {
    return EMPTY;
  }
}

function write(lines: CartLine[]) {
  cache = lines;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
  } catch {
    // Storage full or blocked (private mode): the cart still works for this visit.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) {
      cache = read();
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function getSnapshot(): CartLine[] {
  cache ??= read();
  return cache;
}

function getServerSnapshot(): CartLine[] {
  return EMPTY;
}

export const cartActions = {
  add(variantId: string, quantity = 1) {
    const lines = getSnapshot();
    const existing = lines.find((line) => line.variantId === variantId);
    if (existing) {
      write(
        lines.map((line) =>
          line.variantId === variantId ? { ...line, quantity: Math.min(line.quantity + quantity, MAX_QUANTITY) } : line,
        ),
      );
    } else if (lines.length < MAX_LINES) {
      write([...lines, { variantId, quantity: Math.min(quantity, MAX_QUANTITY) }]);
    }
  },
  setQuantity(variantId: string, quantity: number) {
    if (quantity <= 0) return cartActions.remove(variantId);
    write(
      getSnapshot().map((line) =>
        line.variantId === variantId ? { ...line, quantity: Math.min(quantity, MAX_QUANTITY) } : line,
      ),
    );
  },
  remove(variantId: string) {
    write(getSnapshot().filter((line) => line.variantId !== variantId));
  },
  clear() {
    write(EMPTY);
  },
};

const noopSubscribe = () => () => {};

/** False during server rendering and hydration, true afterwards (avoids an "empty cart" flash). */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}

export function useCart() {
  const lines = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const count = lines.reduce((sum, line) => sum + line.quantity, 0);
  return { lines, count, maxQuantity: MAX_QUANTITY, ...cartActions };
}
