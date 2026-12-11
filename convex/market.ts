"use node";

import { v } from "convex/values";
import { yf } from "./lib/yahoo";
import { overnightBars } from "./lib/alpacaOvernight";
import { delayedOvernightThrough, latestYahooPrice, overnightSession } from "./lib/marketSessions";
import { action, internalAction } from "./_generated/server";
import { env } from "./lib/nodeEnv";
import { internal } from "./_generated/api";


const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const chunk = <T,>(xs: T[], n: number): T[][] =>
  Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
const yahooSymbol = (s: string) => s.replace(/\./g, "-").toUpperCase();

/** Strips legal suffixes: "NVIDIA Corporation" becomes "NVIDIA", "Amazon.com, Inc." becomes "Amazon.com". */
export function cleanName(name: string): string {
  const cleaned = name
    .replace(/\s*-\s*Backpack Securities$/i, "")
    .replace(/\s*xStock$/i, "")
    .replace(/\s+Common Stock$/i, "")
    .replace(/,?\s+(Inc|Incorporated|Corp|Corporation|Co|Company|Ltd|Limited|plc|PLC|PBC|N\.V|S\.A|AG|SE|Holdings? Inc)\.?$/i, "")
    .replace(/,?\s+(Inc|Corp|Ltd|plc|PBC)\.?$/i, "")
    .trim();
  return cleaned || name;
}

// ---------- Jupiter ----------

type JupToken = {
  id: string;
  symbol: string;
  name: string;
  icon?: string;
  tags?: string[];
  isVerified?: boolean;
  liquidity?: number;
  holderCount?: number;
  usdPrice?: number;
  stats24h?: { priceChange?: number };
};

function jupiter() {
  const key = env.JUPITER_API_KEY;
  return key
    ? { base: "https://api.jup.ag", headers: { "x-api-key": key }, gap: 2100 } // free plan: 1 req / 2s
    : { base: "https://lite-api.jup.ag", headers: {} as Record<string, string>, gap: 2100 };
}

async function jupGet<T>(path: string): Promise<T> {
  const j = jupiter();
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(j.base + path, { headers: j.headers });
    if (res.status === 429) {
      await sleep(3000 * (attempt + 1));
      continue;
    }
    if (!res.ok) throw new Error(`Jupiter ${res.status} for ${path}`);
    return (await res.json()) as T;
  }
  throw new Error(`Jupiter rate limited for ${path}`);
}

// Cesto's token list: every stock token Cesto can trade (Ondo, xStocks, Backpack), grouped by company.
type CestoToken = { mint: string; symbol: string; name: string; logoUrl?: string | null; category: string; issuer: string | null; stockTicker: string | null };
const ISSUERS: Record<string, "Ondo" | "xStocks" | "Backpack"> = { ONDO: "Ondo", XSTOCKS: "xStocks", BACKPACK: "Backpack" };
const cestoName = (name: string) => name.replace(/\s*\((Ondo|xStocks|Backpack)[^)]*\)\s*$/i, "").replace(/\s*xStock$/i, "").replace(/\s*-\s*Backpack Securities$/i, "").trim();

async function fetchCestoStocks() {
  const base = (env.CESTO_API_URL ?? "https://api.cesto.co").replace(/\/$/, "");
  const res = await fetch(`${base}/v1/tokens`, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Cesto tokens ${res.status}`);
  const { tokens } = (await res.json()) as { tokens: CestoToken[] };
  return tokens.filter((t) => t.stockTicker && t.issuer && ISSUERS[t.issuer] && t.category === "EQUITY");
}

export const syncUniverse = internalAction({
  args: {},
  handler: async (ctx) => {
    const j = jupiter();
    const cesto = await fetchCestoStocks();

    // Jupiter price, liquidity and holders for every mint (100 per search call).
    const info = new Map<string, JupToken>();
    for (const group of chunk(cesto.map((t) => t.mint), 100)) {
      const rows = await jupGet<JupToken[]>(`/tokens/v2/search?query=${group.join(",")}`);
      for (const r of rows) info.set(r.id, r);
      await sleep(j.gap);
    }

    // One name per company, as the Cesto app shows it (the shortest clean variant).
    const names = new Map<string, string>();
    for (const t of cesto) {
      const sym = yahooSymbol(t.stockTicker!);
      const name = cestoName(t.name);
      if (!names.has(sym) || name.length < names.get(sym)!.length) names.set(sym, name);
    }

    // Keep only companies Yahoo can price (drops pre-IPO names).
    const priced = new Map<string, { name: string; exchange?: string; isEtf: boolean }>();
    for (const group of chunk([...names.keys()], 50)) {
      try {
        const quotes = await yf.quote(group, { return: "array" });
        for (const q of quotes) {
          if (typeof q.regularMarketPrice === "number" && (q.quoteType === "EQUITY" || q.quoteType === "ETF")) {
            priced.set(q.symbol, {
              name: names.get(q.symbol) ?? cleanName(q.longName ?? q.shortName ?? q.symbol),
              exchange: q.fullExchangeName,
              isEtf: q.quoteType === "ETF",
            });
          }
        }
      } catch (e) {
        console.warn("yahoo quote batch failed", String(e).slice(0, 200));
      }
      await sleep(400);
    }

    const tokens = [
      ...cesto.map((t) => {
        const jup = info.get(t.mint);
        return {
          mint: t.mint,
          symbol: t.symbol,
          issuer: ISSUERS[t.issuer!],
          underlying: yahooSymbol(t.stockTicker!),
          name: cestoName(t.name),
          icon: t.logoUrl ?? jup?.icon,
          price: jup?.usdPrice,
          change24h: jup?.stats24h?.priceChange,
          liquidity: jup?.liquidity,
          holders: jup?.holderCount,
        };
      }),
    ].filter((t) => priced.has(t.underlying));

    const assets = [...priced.entries()]
      .filter(([sym]) => tokens.some((t) => t.underlying === sym))
      .map(([symbol, a]) => ({ symbol, ...a }));

    await ctx.runMutation(internal.data.upsertUniverse, { assets, tokens });
    await ctx.scheduler.runAfter(0, internal.market.refreshQuotes, {});
    await ctx.scheduler.runAfter(0, internal.market.refreshCloses, { limit: assets.length });
    await ctx.scheduler.runAfter(0, internal.market.refreshLogos, {});
    console.log(`universe: ${assets.length} assets, ${tokens.length} tokens`);
    return null;
  },
});

// ---------- Prices (frequent) ----------

export const refreshTokenPrices = internalAction({
  args: {},
  handler: async (ctx) => {
    const j = jupiter();
    const mints = await ctx.runQuery(internal.data.activeMints, {});
    for (const group of chunk(mints, 50)) {
      type P = Record<string, { usdPrice?: number; priceChange24h?: number; liquidity?: number } | null>;
      const data = await jupGet<P>(`/price/v3?ids=${group.join(",")}`);
      const prices = Object.entries(data)
        .filter(([, p]) => p && typeof p.usdPrice === "number")
        .map(([mint, p]) => ({ mint, price: p!.usdPrice!, change24h: p!.priceChange24h, liquidity: p!.liquidity }));
      if (prices.length) await ctx.runMutation(internal.data.applyTokenPrices, { prices });
      await sleep(j.gap);
    }
    return null;
  },
});

export const refreshQuotes = internalAction({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const symbols = await ctx.runQuery(internal.data.activeSymbols, {});
    for (const group of chunk(symbols, 50)) {
      try {
        const now = Date.now();
        // Keep checking through the last delayed bars after premarket opens.
        const session = overnightSession(now, 25);
        const [quotes, overnight] = await Promise.all([
          yf.quote(group, { return: "array" }),
          session
            ? overnightBars(group, session.start, delayedOvernightThrough(now, session.end)).catch((error) => {
                console.warn(error instanceof Error ? error.message : "Overnight quotes failed");
                return null;
              })
            : null,
        ]);
        const rows = quotes
          .filter((q) => typeof q.regularMarketPrice === "number")
          .map((q) => {
            const yahoo = latestYahooPrice({
              regularMarketPrice: q.regularMarketPrice,
              regularMarketTime: q.regularMarketTime,
              preMarketPrice: q.preMarketPrice,
              preMarketTime: q.preMarketTime,
              postMarketPrice: q.postMarketPrice,
              postMarketTime: q.postMarketTime,
            });
            const overnightPrice = overnight?.bySymbol[q.symbol]?.at(-1);
            const useOvernight = overnightPrice && overnightPrice.at > (yahoo?.at ?? 0);
            const latest = useOvernight ? overnightPrice : yahoo;
            return {
              symbol: q.symbol,
              price: latest?.price ?? q.regularMarketPrice!,
              priceAsOf: latest?.at,
              overnightQuoteStart: useOvernight ? overnight?.start : undefined,
              change: q.regularMarketChange,
              change1d: q.regularMarketChangePercent,
              marketState: q.marketState,
              isEtf: q.quoteType === "ETF",
            };
          });
        if (rows.length) await ctx.runMutation(internal.data.applyQuotes, { quotes: rows, overnight: overnight ?? undefined });
      } catch (e) {
        console.warn("yahoo quotes failed", String(e).slice(0, 200));
      }
      await sleep(400);
    }
    return null;
  },
});

async function massiveCloses(symbol: string): Promise<number[] | null> {
  const key = env.MASSIVE_API_KEY;
  if (!key) return null;
  const day = (d: Date) => d.toISOString().slice(0, 10);
  const from = day(new Date(Date.now() - 45 * 864e5));
  const to = day(new Date());
  const ticker = encodeURIComponent(symbol.replace(/-/g, "."));
  const res = await fetch(
    `https://api.massive.com/v2/aggs/ticker/${ticker}/range/1/day/${from}/${to}?adjusted=true&sort=asc&limit=60&apiKey=${key}`,
  );
  if (!res.ok) return null;
  const body = (await res.json()) as { results?: { c: number }[] };
  return body.results?.map((r) => r.c) ?? null;
}

export const refreshCloses = internalAction({
  args: { limit: v.number() },
  handler: async (ctx, args) => {
    const symbols = await ctx.runQuery(internal.data.stalestCloses, { limit: args.limit });
    for (const symbol of symbols) {
      try {
        const period1 = new Date(Date.now() - 45 * 864e5);
        const chart = await yf.chart(symbol, { period1, interval: "1d", events: "split" });
        const bars = chart.quotes.filter((q) => typeof q.close === "number");
        const closes = bars.map((q) => q.close as number);
        const splits = (chart.events?.splits ?? [])
          .map((split) => ({
            at: split.date.getTime(),
            factor: split.denominator / split.numerator,
            closeBefore: bars.findLast((q) => q.date.getTime() < split.date.getTime())?.close as number | undefined,
          }))
          .filter((split) => Number.isFinite(split.factor) && split.factor > 0 && split.factor !== 1)
          .sort((a, b) => a.at - b.at);
        await ctx.runMutation(internal.data.applyCloses, { symbol, closes, splits, splitsSince: period1.getTime() });
      } catch (e) {
        console.warn(`chart ${symbol} failed, trying Massive`, String(e).slice(0, 160));
        const closes = await massiveCloses(symbol).catch(() => null);
        if (closes?.length) await ctx.runMutation(internal.data.applyCloses, { symbol, closes });
      }
      await sleep(350);
    }
    return null;
  },
});

// ---------- Logos (daily, after the universe sync) ----------

export const refreshLogos = internalAction({
  args: {},
  handler: async (ctx) => {
    const symbols = await ctx.runQuery(internal.data.activeSymbols, {});
    const key = env.FINNHUB_API_KEY;
    const logos: { symbol: string; logo: string }[] = [];
    for (const symbol of symbols) {
      let logo: string | undefined;
      if (key) {
        try {
          const res = await fetch(
            `https://finnhub.io/api/v1/stock/profile2?symbol=${encodeURIComponent(symbol.replace(/-/g, "."))}&token=${key}`,
          );
          if (res.ok) logo = ((await res.json()) as { logo?: string }).logo || undefined;
        } catch {
          // fall through to the FMP image
        }
        await sleep(1100); // Finnhub free plan: 60 calls / min
      }
      // FMP serves a logo for most US tickers and ETFs, and a neutral placeholder for the rest.
      logos.push({ symbol, logo: logo ?? `https://financialmodelingprep.com/image-stock/${encodeURIComponent(symbol)}.png` });
    }
    await ctx.runMutation(internal.data.setLogos, { logos });
    return null;
  },
});

// ---------- Price history for the detail chart (on demand) ----------

const RANGES = {
  "24H": { interval: "5m", lookbackDays: 6, spanDays: 1 },
  "3D": { interval: "15m", lookbackDays: 9, spanDays: 3 },
  "7D": { interval: "30m", lookbackDays: 14, spanDays: 7 },
  "1M": { interval: "60m", lookbackDays: 35, spanDays: 31 },
  "6M": { interval: "1d", lookbackDays: 186, spanDays: 183 },
  "1Y": { interval: "1d", lookbackDays: 370, spanDays: 366 },
  "3Y": { interval: "1wk", lookbackDays: 3 * 366 + 7, spanDays: 3 * 366 },
  All: { interval: "1mo", lookbackDays: 0, spanDays: 0 },
} as const;

export const chart = action({
  args: {
    symbol: v.string(),
    range: v.union(...Object.keys(RANGES).map((r) => v.literal(r as keyof typeof RANGES))),
  },
  handler: async (_ctx, args): Promise<{ t: number; v: number }[]> => {
    const cfg = RANGES[args.range];
    const period1 = cfg.lookbackDays ? new Date(Date.now() - cfg.lookbackDays * 864e5) : new Date("1970-01-02");
    const res = await yf.chart(args.symbol, { period1, interval: cfg.interval, includePrePost: false });
    const pts = res.quotes
      .filter((q) => typeof q.close === "number")
      .map((q) => ({ t: Math.floor(new Date(q.date).getTime() / 1000), v: q.close as number }));
    if (!cfg.spanDays || !pts.length) return pts;
    // Anchor the window on the latest data point so weekends and holidays still show the last sessions.
    const end = pts[pts.length - 1].t;
    return pts.filter((p) => p.t >= end - cfg.spanDays * 86400);
  },
});

// ---------- Key stats (on demand from the detail screen) ----------

export const ensureKeyStats = action({
  args: { symbol: v.string() },
  handler: async (ctx, args) => {
    const fetchedAt = await ctx.runQuery(internal.data.keyStatsAge, { symbol: args.symbol });
    if (fetchedAt && Date.now() - fetchedAt < 30 * 60e3) return null;
    const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : undefined);
    let s;
    try {
      s = await yf.quoteSummary(args.symbol, { modules: ["price", "summaryDetail", "calendarEvents"] });
    } catch (e) {
      console.warn(`yahoo key stats ${args.symbol} failed, trying Finnhub`, String(e).slice(0, 160));
      const key = env.FINNHUB_API_KEY;
      if (!key) throw e;
      const res = await fetch(
        `https://finnhub.io/api/v1/stock/metric?symbol=${encodeURIComponent(args.symbol.replace(/-/g, "."))}&metric=all&token=${key}`,
      );
      if (!res.ok) throw e;
      const m = ((await res.json()) as { metric?: Record<string, unknown> }).metric ?? {};
      const millions = (x: unknown) => (num(x) === undefined ? undefined : num(x)! * 1e6);
      await ctx.runMutation(internal.data.saveKeyStats, {
        symbol: args.symbol,
        marketCap: millions(m.marketCapitalization),
        pe: num(m.peTTM),
        avgVolume: millions(m["10DayAverageTradingVolume"]),
        low52: num(m["52WeekLow"]),
        high52: num(m["52WeekHigh"]),
      });
      return null;
    }
    const earnings = s.calendarEvents?.earnings?.earningsDate?.[0];
    await ctx.runMutation(internal.data.saveKeyStats, {
      symbol: args.symbol,
      marketCap: num(s.price?.marketCap),
      pe: num(s.summaryDetail?.trailingPE),
      volume: num(s.summaryDetail?.volume),
      avgVolume: num(s.summaryDetail?.averageVolume),
      low52: num(s.summaryDetail?.fiftyTwoWeekLow),
      high52: num(s.summaryDetail?.fiftyTwoWeekHigh),
      earningsDate: earnings ? new Date(earnings).getTime() : undefined,
    });
    return null;
  },
});
