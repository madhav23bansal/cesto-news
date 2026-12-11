// Cesto's live baskets with their holdings and returns. Cesto's API doesn't allow browser requests from other sites,
// so the app reads it through this route; Vercel's edge cache keeps it for 10 minutes.
type Listing = { slug: string; name: string; description?: string; logoUrl?: string; isActive: boolean; isPublished: boolean };
type Perf = { avgPercentChange?: number } | null;
type Node = { amount?: { percentage?: number }; parameters?: { toToken?: unknown } };
type Product = { slug: string; name: string; description?: string; logoUrl?: string; tokenPerformance7d?: Perf; tokenPerformance30d?: Perf; definition?: { bucket?: { nodes?: Node[] } } };
type Token = { mint: string; symbol: string; name: string; stockTicker: string | null };

const BASE = (process.env.CESTO_API_URL ?? "https://api.cesto.co").replace(/\/$/, "");
const clean = (name: string) => name.replace(/\s*\((Ondo|xStocks|Backpack)[^)]*\)\s*$/i, "").trim();

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { signal: AbortSignal.timeout(15_000), next: { revalidate: 600 } });
  if (!res.ok) throw new Error(`Cesto ${res.status} for ${path}`);
  return (await res.json()) as T;
}

export async function GET() {
  try {
    const [listings, { tokens }] = await Promise.all([get<Listing[]>("/products"), get<{ tokens: Token[] }>("/v1/tokens")]);
    const byMint = new Map(tokens.map((t) => [t.mint, t]));
    const live = listings.filter((l) => l.isActive && l.isPublished);
    const baskets = await Promise.all(live.map(async (l) => {
      const p = await get<Product>(`/products/${encodeURIComponent(l.slug)}`);
      const holdings = (p.definition?.bucket?.nodes ?? []).flatMap((n) => {
        const t = typeof n.parameters?.toToken === "string" ? byMint.get(n.parameters.toToken) : undefined;
        const weight = n.amount?.percentage ?? 0;
        return t && weight > 0 ? [{ symbol: t.stockTicker ?? t.symbol, name: clean(t.name), weight, stock: !!t.stockTicker }] : [];
      }).sort((a, b) => b.weight - a.weight);
      return {
        slug: p.slug,
        name: p.name,
        description: p.description ?? l.description ?? "",
        logoUrl: p.logoUrl ?? l.logoUrl ?? null,
        return7d: p.tokenPerformance7d?.avgPercentChange ?? null,
        return30d: p.tokenPerformance30d?.avgPercentChange ?? null,
        holdings,
      };
    }));
    return Response.json({ baskets }, { headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=300" } });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Could not load baskets" }, { status: 502 });
  }
}
