"use node";

// Market-wide news: the Fed, policy and tariffs, wars, oil, crypto. Company news comes from news.ts; this reads
// free topic feeds every 10 minutes, and one AI call groups new headlines into stories (or adds them to an open one)
// and writes each card in the same format as company stories. Each story is tied to the market it moves most
// (SPY, QQQ, TLT, USO, GLD, IBIT, ITA), so the card's price strip and "Since news" show that market.
import { createHash } from "node:crypto";
import { v } from "convex/values";
import { XMLParser } from "fast-xml-parser";
import OpenAI from "openai";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { env } from "./lib/nodeEnv";
import { candidates as linkCandidates, verify as verifyLinks, type Link, type TokenRef } from "./lib/links";

type Feed = { id: string; url: string; outlet?: string; googleNews?: boolean };
const google = (id: string, q: string): Feed => ({
  id,
  googleNews: true,
  url: `https://news.google.com/rss/search?q=${encodeURIComponent(`${q} when:1d`)}&hl=en-US&gl=US&ceid=US:en`,
});

// Free feeds tested on 2026-12-11 (see PLAN-cesto.md, source audit).
const FEEDS: Feed[] = [
  google("gn-markets", "stock market OR Wall Street OR S&P 500 OR Nasdaq"),
  google("gn-fed", "Federal Reserve OR Powell OR inflation OR CPI OR jobs report"),
  google("gn-policy", "Trump tariffs OR Trump executive order OR White House economy OR Treasury Bessent"),
  google("gn-geo", "Iran OR Israel strike OR Strait of Hormuz OR Ukraine Russia OR China Taiwan"),
  google("gn-oil", "oil prices OR OPEC OR crude"),
  google("gn-crypto", "bitcoin OR crypto market OR Solana OR SEC crypto"),
  google("gn-bloomberg", "site:bloomberg.com markets OR economy"),
  google("gn-reuters", "site:reuters.com markets OR economy"),
  { id: "wsj-markets", url: "https://feeds.content.dowjones.io/public/rss/RSSMarketsMain", outlet: "Wall Street Journal" },
  { id: "fed-press", url: "https://www.federalreserve.gov/feeds/press_all.xml", outlet: "Federal Reserve" },
  { id: "white-house", url: "https://www.whitehouse.gov/news/feed/", outlet: "White House" },
  { id: "truth-trump", url: "https://www.trumpstruth.org/feed", outlet: "Truth Social (Trump)" },
  { id: "the-block", url: "https://www.theblock.co/rss.xml", outlet: "The Block" },
  { id: "cointelegraph", url: "https://cointelegraph.com/rss", outlet: "Cointelegraph" },
];

const CATEGORIES = ["US markets", "Fed & rates", "Policy & tariffs", "War & geopolitics", "Oil & commodities", "Crypto"] as const;
// Market funds a market-wide story can move, described in plain words for the AI.
const MARKETS: TokenRef[] = [
  { symbol: "SPY", name: "US stocks overall (S&P 500)" },
  { symbol: "QQQ", name: "Tech stocks (Nasdaq 100)" },
  { symbol: "TLT", name: "Long-term US government bonds (interest rates)" },
  { symbol: "USO", name: "Oil" },
  { symbol: "GLD", name: "Gold" },
  { symbol: "IBIT", name: "Bitcoin" },
  { symbol: "ITA", name: "US defense stocks" },
];
const BATCH = 40;
let tokenCache: { at: number; list: TokenRef[] } | null = null;
const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@", textNodeName: "#text" });

type Raw = { newsId: string; headline: string; publisher?: string; link?: string; publishedAt: number; summary?: string };

const text = (value: unknown): string => {
  const raw = typeof value === "object" && value !== null ? String((value as Record<string, unknown>)["#text"] ?? "") : String(value ?? "");
  return raw.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/\s+/g, " ").trim();
};
const id = (s: string) => `macro:${createHash("sha1").update(s).digest("hex").slice(0, 20)}`;

async function readFeed(feed: Feed): Promise<Raw[]> {
  const res = await fetch(feed.url, {
    headers: { "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`${feed.id} HTTP ${res.status}`);
  const doc = xml.parse(await res.text());
  const items = [doc?.rss?.channel?.item ?? []].flat() as Array<Record<string, unknown>>;
  const since = Date.now() - 24 * 3_600_000;
  return items.flatMap((item) => {
    let headline = text(item.title);
    let publisher = feed.outlet;
    if (feed.googleNews) {
      publisher = text(item.source) || publisher;
      if (publisher && headline.endsWith(` - ${publisher}`)) headline = headline.slice(0, -(publisher.length + 3));
    }
    const link = text(item.link) || undefined;
    const publishedAt = Date.parse(text(item.pubDate)) || Date.now();
    if (!headline || publishedAt < since) return [];
    return [{ newsId: id(link ?? headline), headline, publisher, link, publishedAt, summary: feed.googleNews ? undefined : text(item.description).slice(0, 300) || undefined }];
  });
}

const SYSTEM = `You run the market-wide news desk of a stock and crypto news app read by an active investor.
You get new headlines from many outlets and a list of open stories. Group them into events and write story cards.
Only market-wide news belongs here: central banks and rates, inflation and jobs data, government policy and tariffs, wars and geopolitics, oil and commodities, the overall stock market, and the crypto market. Skip news about a single company (another desk covers it), sports, lifestyle, opinion pieces without news, "stocks to buy" lists and ads.
Match a headline to an open story only when it reports the same development. Several new headlines about the same new event share one new card.
Card rules:
- title: plain English, at most 12 words, says what happened; lead with the key number when there is one.
- summary: 40 to 60 words: what happened and the direct consequence for markets. Use the headlines' facts only; never invent numbers.
- bullets: 1 to 3, at most 18 words each, on what it means for markets or what to watch; tone up/down only when the effect on stocks is clear, otherwise neutral.
- impact 1-5: 5 = market-moving surprise (Fed decision, war escalation, major tariff move, crash); 4 = important for a whole sector, oil, rates or crypto; 3 = notable; 2 = minor; 1 = trivia.
- priority: urgent (exceptional, act today), high (worth seeing today), medium (useful), low (routine).
- sentiment for stocks overall: bullish, bearish, mixed or neutral.
- category: one of ${CATEGORIES.join(", ")}.
- links: tokens from the TOKENS list this event clearly moves or is about, best first. role "market" for a market fund (SPY, QQQ, TLT, USO, GLD, IBIT, ITA), "main" for a company the event is about, "affected" for one it directly changes. evidence: a short exact quote (5 to 20 words) from one of the story's headlines or snippets. Only link a market when the event plausibly moves its price (a wallet bug does not move bitcoin's price; a Fed rate decision moves TLT and SPY). An empty list is fine.
Answer with JSON only.`;

type Card = {
  title: string; summary: string; bullets: { text: string; tone: "up" | "down" | "neutral" }[];
  impact: number; priority: "low" | "medium" | "high" | "urgent"; sentiment: "bullish" | "bearish" | "mixed" | "neutral";
  category: string; links?: unknown;
};
type Reply = { items: Array<{ i: number; story?: string; new?: string; skip?: boolean }>; new_stories: Array<Card & { ref: string }>; updated_stories?: Array<Card & { id: string }> };

function checkCard(c: Partial<Card>): Card | null {
  if (!c || typeof c.title !== "string" || typeof c.summary !== "string" || !Array.isArray(c.bullets)) return null;
  const impact = Math.max(1, Math.min(5, Math.round(Number(c.impact) || 1)));
  return {
    title: c.title.trim().replace(/\.$/, ""),
    summary: c.summary.trim(),
    bullets: c.bullets.filter((b) => typeof b?.text === "string").slice(0, 3).map((b) => ({ text: b.text.trim(), tone: b.tone === "up" || b.tone === "down" ? b.tone : "neutral" })),
    impact,
    priority: (["low", "medium", "high", "urgent"] as const).includes(c.priority as never) ? c.priority! : impact >= 5 ? "urgent" : impact === 4 ? "high" : impact === 3 ? "medium" : "low",
    sentiment: (["bullish", "bearish", "mixed", "neutral"] as const).includes(c.sentiment as never) ? c.sentiment! : "neutral",
    category: CATEGORIES.includes(c.category as never) ? c.category! : "US markets",
    links: c.links,
  };
}

/** Tries LLM_MODEL then each LLM_FALLBACK_MODEL; a reply that is not the JSON we asked for counts as a failure. */
async function ask(user: string): Promise<{ reply: Reply; model: string }> {
  const baseURL = env.LLM_BASE_URL;
  const apiKey = env.LLM_API_KEY;
  if (!baseURL || !apiKey) throw new Error("LLM_BASE_URL and LLM_API_KEY must be set");
  const client = new OpenAI({ baseURL: `${baseURL.replace(/\/$/, "")}/v1`, apiKey, timeout: 90_000, maxRetries: 0 });
  const models = [env.LLM_MODEL ?? "gpt-6.1-terra", ...(env.LLM_FALLBACK_MODEL ?? "").split(",").map((m) => m.trim()).filter(Boolean)];
  const reasons: string[] = [];
  for (const model of [...new Set(models)].filter((m) => !m.startsWith("claude-"))) {
    try {
      const res = await client.chat.completions.create({
        model,
        max_completion_tokens: 6000,
        response_format: { type: "json_object" },
        messages: [{ role: "system", content: SYSTEM }, { role: "user", content: user }],
      });
      const content = res.choices[0]?.message?.content ?? "";
      const reply = JSON.parse(content.slice(content.indexOf("{"), content.lastIndexOf("}") + 1)) as Reply;
      if (!Array.isArray(reply.items) || !Array.isArray(reply.new_stories)) throw new Error("reply is missing items or new_stories");
      return { reply, model };
    } catch (error) {
      reasons.push(`${model}: ${error instanceof Error ? error.message.slice(0, 120) : "error"}`);
    }
  }
  throw new Error(`every model failed: ${reasons.join(" | ")}`);
}

export const poll = internalAction({
  args: {},
  returns: v.object({ read: v.number(), fresh: v.number(), created: v.number(), updated: v.number(), failedFeeds: v.array(v.string()) }),
  handler: async (ctx): Promise<{ read: number; fresh: number; created: number; updated: number; failedFeeds: string[] }> => {
    const failedFeeds: string[] = [];
    const all = (await Promise.all(FEEDS.map((f) => readFeed(f).catch((e: unknown) => {
      failedFeeds.push(e instanceof Error ? e.message : f.id);
      return [] as Raw[];
    })))).flat();
    const unique = [...new Map(all.map((r) => [r.newsId, r])).values()].sort((a, b) => b.publishedAt - a.publishedAt);
    const known = new Set<string>(await ctx.runQuery(internal.macroData.seen, { ids: unique.map((r) => r.newsId) }));
    const fresh = unique.filter((r) => !known.has(r.newsId)).slice(0, BATCH);
    if (!fresh.length) return { read: all.length, fresh: 0, created: 0, updated: 0, failedFeeds };

    const open = await ctx.runQuery(internal.macroData.recent, {});
    if (!tokenCache || Date.now() - tokenCache.at > 30 * 60_000) tokenCache = { at: Date.now(), list: await ctx.runQuery(internal.data.tokenIndex, {}) };
    const allText = fresh.map((r) => `${r.headline} ${r.summary ?? ""}`).join(" \n ");
    const tokens = [...MARKETS, ...linkCandidates(allText, tokenCache.list, [], 30).filter((t) => !MARKETS.some((m) => m.symbol === t.symbol))];
    const user = [
      "TOKENS (symbol | what it is):",
      tokens.map((t) => `${t.symbol} | ${t.name}`).join("\n"),
      "",
      "OPEN STORIES (id | category | title):",
      open.map((s) => `${s.id} | ${s.category ?? ""} | ${s.title}`).join("\n") || "(none)",
      "",
      "NEW HEADLINES (i | outlet | time UTC | headline | snippet):",
      fresh.map((r, i) => `${i} | ${r.publisher ?? "?"} | ${new Date(r.publishedAt).toISOString().slice(0, 16)} | ${r.headline} | ${r.summary ?? ""}`).join("\n"),
      "",
      `Reply JSON: {"items":[{"i":0,"story":"<open story id>"} or {"i":1,"new":"a"} or {"i":2,"skip":true}],
"new_stories":[{"ref":"a","title":"...","summary":"...","bullets":[{"text":"...","tone":"up|down|neutral"}],"impact":1-5,"priority":"low|medium|high|urgent","sentiment":"bullish|bearish|mixed|neutral","category":"...","links":[{"symbol":"USO","role":"market|main|affected","evidence":"exact quote"}]}],
"updated_stories":[{"id":"<open story id>", ...the full card rewritten with the new evidence...}]}  (updated_stories only when new headlines change an open story)`,
    ].join("\n");
    const { reply, model } = await ask(user);

    const openIds = new Set(open.map((s) => s.id as string));
    const groups = new Map<string, Raw[]>();
    for (const d of reply.items) {
      const r = fresh[d.i];
      if (!r || d.skip) continue;
      const key = d.story && openIds.has(d.story) ? `open:${d.story}` : d.new ? `new:${d.new}` : null;
      if (key) groups.set(key, [...(groups.get(key) ?? []), r]);
    }
    const sources = (rows: Raw[]) => rows.map((r) => ({
      site: r.publisher ?? "Unknown",
      headline: r.headline,
      link: r.link,
      level: "Report" as const,
      publishedAt: r.publishedAt,
      receipts: [{ provider: "macro", receivedAt: Date.now() }],
    }));
    type Out = Omit<Card, "links"> & { links: Link[]; symbol: string; existing?: Id<"stories">; newsId: string; headline: string; publisher?: string; link?: string; publishedAt: number; sources: ReturnType<typeof sources>; model: string };
    const stories: Out[] = [];
    for (const raw of reply.new_stories) {
      const rows = groups.get(`new:${raw.ref}`);
      const card = checkCard(raw);
      if (!rows?.length || !card) continue;
      const first = [...rows].sort((a, b) => a.publishedAt - b.publishedAt)[0];
      const links = verifyLinks(card.links, rows.map((r) => `${r.headline} ${r.summary ?? ""}`).join(" "), tokens);
      stories.push({ ...card, links, symbol: links[0]?.symbol ?? "MACRO", newsId: id(`story:${first.newsId}`), headline: first.headline, publisher: first.publisher, link: first.link, publishedAt: first.publishedAt, sources: sources(rows), model });
    }
    const rewrites = new Map((reply.updated_stories ?? []).map((u) => [u.id, u]));
    let updated = 0;
    for (const [key, rows] of groups) {
      if (!key.startsWith("open:")) continue;
      const storyId = key.slice(5);
      const prior = open.find((s) => s.id === storyId)!;
      const card = checkCard(rewrites.get(storyId) ?? {}) ?? null;
      const first = [...rows].sort((a, b) => a.publishedAt - b.publishedAt)[0];
      const links = card ? verifyLinks(card.links, rows.map((r) => `${r.headline} ${r.summary ?? ""}`).join(" "), tokens) : [];
      stories.push({
        ...(card ?? { title: prior.title, summary: "", bullets: [], impact: 1, priority: "low" as const, sentiment: "neutral" as const, category: prior.category ?? "US markets" }),
        links,
        symbol: prior.symbol,
        existing: storyId as Id<"stories">, newsId: id(`story:${storyId}`), headline: first.headline, publisher: first.publisher, link: first.link, publishedAt: first.publishedAt, sources: sources(rows), model,
      });
      updated += 1;
    }
    // Open stories only get new text when the model rewrote them; otherwise just their sources grow.
    const finalStories = stories.filter((s) => !s.existing || s.summary);
    const coverageOnly = stories.filter((s) => s.existing && !s.summary);
    await ctx.runMutation(internal.macroData.apply, {
      items: fresh.map(({ summary: _summary, ...r }) => r),
      stories: finalStories,
    });
    if (coverageOnly.length) await ctx.runMutation(internal.macroData.addSources, { updates: coverageOnly.map((s) => ({ storyId: s.existing!, sources: s.sources })) });
    return { read: all.length, fresh: fresh.length, created: finalStories.length - (updated - coverageOnly.length), updated, failedFeeds };
  },
});
