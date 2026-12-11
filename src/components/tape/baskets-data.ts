import { useEffect, useState } from "react";

export type Holding = { symbol: string; name: string; weight: number; stock: boolean };
export type Basket = { slug: string; name: string; description: string; logoUrl: string | null; return7d: number | null; return30d: number | null; holdings: Holding[] };

// One request per app session, shared by the Baskets and Markets tabs.
let cached: Promise<Basket[]> | null = null;
export function loadBaskets(): Promise<Basket[]> {
  cached ??= fetch("/api/baskets")
    .then(async (res) => {
      const body = (await res.json()) as { baskets?: Basket[]; error?: string };
      if (!res.ok || !body.baskets) throw new Error(body.error ?? `HTTP ${res.status}`);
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
export function useBasketHolders(): Map<string, string[]> | null {
  const [holders, setHolders] = useState<Map<string, string[]> | null>(null);
  useEffect(() => {
    let alive = true;
    loadBaskets()
      .then((baskets) => {
        const map = new Map<string, string[]>();
        for (const b of baskets) for (const h of b.holdings) if (h.stock) map.set(holdingKey(h.symbol), [...(map.get(holdingKey(h.symbol)) ?? []), b.name]);
        if (alive) setHolders(map);
      })
      .catch(() => alive && setHolders(new Map()));
    return () => {
      alive = false;
    };
  }, []);
  return holders;
}
