import { useEffect, useState } from "react";
import { readLocal, writeLocal } from "./local-cache";

export type Holding = { symbol: string; name: string; weight: number; stock: boolean };
export type Basket = { slug: string; name: string; description: string; logoUrl: string | null; return7d: number | null; return30d: number | null; holdings: Holding[] };

// One request per app session, shared by the Baskets and Markets tabs.
let cached: Promise<Basket[]> | null = null;
export function loadBaskets(): Promise<Basket[]> {
  cached ??= fetch("/api/baskets")
    .then(async (res) => {
      const body = (await res.json()) as { baskets?: Basket[]; error?: string };
      if (!res.ok || !body.baskets) throw new Error(body.error ?? `HTTP ${res.status}`);
      writeLocal("baskets", body.baskets);
      return body.baskets;
    })
    .catch((error: unknown) => {
      cached = null; // let the next visit try again
      throw error;
    });
  return cached;
}

/** Stock symbol (Yahoo style, "BRK-B") → names of the baskets that hold it. */
export const holdingKey = (symbol: string) => symbol.replace(/\./g, "-").toUpperCase();
/** The last baskets this device saw, for an instant first paint. */
export const cachedBaskets = () => readLocal<Basket[]>("baskets");

function holdersOf(baskets: Basket[]) {
  const map = new Map<string, string[]>();
  for (const b of baskets) for (const h of b.holdings) if (h.stock) map.set(holdingKey(h.symbol), [...(map.get(holdingKey(h.symbol)) ?? []), b.name]);
  return map;
}

export function useBasketHolders(): Map<string, string[]> | null {
  const [holders, setHolders] = useState<Map<string, string[]> | null>(() => {
    const cached = cachedBaskets();
    return cached ? holdersOf(cached) : null;
  });
  useEffect(() => {
    let alive = true;
    loadBaskets()
      .then((baskets) => {
        if (alive) setHolders(holdersOf(baskets));
      })
      .catch(() => alive && setHolders((prev) => prev ?? new Map()));
    return () => {
      alive = false;
    };
  }, []);
  return holders;
}

// Calendar data, shared the same way.
export type CalendarEvent = { title: string; country: string; at: number; impact: string; forecast: string | null; previous: string | null };
let calendarCached: Promise<CalendarEvent[]> | null = null;
export const cachedCalendar = () => readLocal<CalendarEvent[]>("calendar");
export function loadCalendar(): Promise<CalendarEvent[]> {
  calendarCached ??= fetch("/api/calendar")
    .then(async (res) => {
      const body = (await res.json()) as { events?: CalendarEvent[]; error?: string };
      if (!res.ok || !body.events) throw new Error(body.error ?? `HTTP ${res.status}`);
      writeLocal("calendar", body.events);
      return body.events;
    })
    .catch((error: unknown) => {
      calendarCached = null;
      throw error;
    });
  return calendarCached;
}
