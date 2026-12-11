import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation, internalQuery } from "./_generated/server";
import { coverageSource, newsPriority, sentiment, storyLink, tone } from "./schema";
import { mergeCoverage } from "./lib/events";
import { notificationPriority, priorityRank } from "./lib/newsClassification";

/** Which of these macro item ids we have already seen. */
export const seen = internalQuery({
  args: { ids: v.array(v.string()) },
  returns: v.array(v.string()),
  handler: async (ctx, { ids }) => {
    const found: string[] = [];
    for (const id of ids) {
      const row = await ctx.db.query("newsItems").withIndex("by_newsId", (q) => q.eq("newsId", id)).first();
      if (row) found.push(id);
    }
    return found;
  },
});

/** Open macro stories from the last 36 hours, for matching new headlines to them. */
export const recent = internalQuery({
  args: {},
  returns: v.array(v.object({ id: v.id("stories"), title: v.string(), category: v.optional(v.string()), symbol: v.string() })),
  handler: async (ctx) => {
    const since = Date.now() - 36 * 3_600_000;
    const rows = await ctx.db.query("stories").withIndex("by_publishedAt", (q) => q.gt("publishedAt", since)).order("desc").take(600);
    return rows
      .filter((s) => s.scope === "macro" && !s.mergedInto && !s.discarded)
      .slice(0, 80)
      .map((s) => ({ id: s._id, title: s.title, category: s.category, symbol: s.symbol }));
  },
});

const story = v.object({
  existing: v.optional(v.id("stories")),
  newsId: v.string(),
  symbol: v.string(),
  category: v.string(),
  title: v.string(),
  summary: v.string(),
  bullets: v.array(v.object({ text: v.string(), tone })),
  impact: v.number(),
  priority: newsPriority,
  sentiment,
  headline: v.string(),
  publisher: v.optional(v.string()),
  link: v.optional(v.string()),
  publishedAt: v.number(),
  sources: v.array(coverageSource),
  links: v.array(storyLink),
  model: v.string(),
});

/** Saves macro stories the same way company stories are saved, so the feed and alerts treat them alike. */
export const apply = internalMutation({
  args: {
    items: v.array(v.object({ newsId: v.string(), headline: v.string(), publisher: v.optional(v.string()), link: v.optional(v.string()), publishedAt: v.number() })),
    stories: v.array(story),
  },
  returns: v.null(),
  handler: async (ctx, { items, stories }) => {
    for (const item of items) {
      const exists = await ctx.db.query("newsItems").withIndex("by_newsId", (q) => q.eq("newsId", item.newsId)).first();
      if (!exists) await ctx.db.insert("newsItems", { ...item, symbol: "MACRO", source: "macro", receivedAt: Date.now(), status: "done" });
    }
    for (const s of stories) {
      const target = s.existing ? await ctx.db.get("stories", s.existing) : null;
      let coverage = target?.coverage ?? [];
      for (const source of s.sources) coverage = mergeCoverage(coverage, source);
      const priority = notificationPriority({ priority: s.priority, impact: s.impact, coverage });
      const alertPriority = target?.alertPriority ?? "low";
      const alert = s.impact >= 3 && priorityRank(priority) > priorityRank(alertPriority);
      if (target && !target.mergedInto) {
        await ctx.db.patch("stories", target._id, {
          title: s.title,
          summary: s.summary,
          bullets: s.bullets,
          impact: Math.max(target.impact ?? 0, s.impact),
          priority: s.priority,
          sentiment: s.sentiment,
          coverage,
          links: s.links.length ? s.links : target.links,
          publishedAt: Math.min(target.publishedAt, s.publishedAt),
          alertPriority: alert ? priority : alertPriority,
          // Shown only with at least one verified affected token.
          feedVisible: Math.max(target.impact ?? 0, s.impact) >= 3 && (s.links.length > 0 || (target.links?.length ?? 0) > 0),
          model: s.model,
        });
        if (alert) await ctx.scheduler.runAfter(0, internal.alerts.enqueue, { storyId: target._id });
        continue;
      }
      // "Since news" for a macro story is measured on the market it moves.
      const proxy = await ctx.db.query("assets").withIndex("by_symbol", (q) => q.eq("symbol", s.symbol)).unique();
      const storyId = await ctx.db.insert("stories", {
        newsId: s.newsId,
        symbol: s.symbol,
        title: s.title,
        summary: s.summary,
        bullets: s.bullets,
        headline: s.headline,
        publisher: s.publisher,
        link: s.link,
        publishedAt: s.publishedAt,
        publicTimeKind: "published",
        model: s.model,
        impact: s.impact,
        sentiment: s.sentiment,
        priority: s.priority,
        topic: "market",
        alertPriority: alert ? priority : "low",
        coverage,
        links: s.links,
        referencePrice: proxy?.price,
        // Shown only with at least one verified affected token (owner rule, 2026-12-11).
        feedVisible: s.impact >= 3 && s.links.length > 0,
        scope: "macro",
        category: s.category,
        urgentAt: alert && priority === "urgent" ? Date.now() : undefined,
      });
      if (alert) await ctx.scheduler.runAfter(0, internal.alerts.enqueue, { storyId });
    }
    return null;
  },
});

/** Adds new reports to open macro stories without rewriting their text. */
export const addSources = internalMutation({
  args: { updates: v.array(v.object({ storyId: v.id("stories"), sources: v.array(coverageSource) })) },
  returns: v.null(),
  handler: async (ctx, { updates }) => {
    for (const u of updates) {
      const s = await ctx.db.get("stories", u.storyId);
      if (!s || s.mergedInto) continue;
      let coverage = s.coverage ?? [];
      for (const source of u.sources) coverage = mergeCoverage(coverage, source);
      await ctx.db.patch("stories", s._id, { coverage });
    }
    return null;
  },
});

/** Hides market-wide stories saved before links existed, or with no verified affected token. */
export const hideUnlinked = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    let hidden = 0;
    const since = Date.now() - 7 * 86_400_000;
    for await (const s of ctx.db.query("stories").withIndex("by_publishedAt", (q) => q.gt("publishedAt", since))) {
      if (s.scope === "macro" && s.feedVisible !== false && !(s.links?.length)) {
        await ctx.db.patch("stories", s._id, { feedVisible: false });
        hidden += 1;
      }
    }
    return hidden;
  },
});
