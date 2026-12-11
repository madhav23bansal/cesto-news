import { useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, ChevronDown, ChevronRight } from "lucide-react";
import { api } from "@convex/_generated/api";
import { Skeleton } from "@/components/ui/skeleton";
import { fmtArrowPct, fmtPct, fmtPrice, toneClass } from "@/lib/format";
import { Sparkline } from "./charts";
import { Logo } from "./logo";
import { Segmented } from "./period-toggle";
import { holdingKey, useBasketHolders } from "./baskets-data";
import { readLocal, writeLocal } from "./local-cache";
import { useEffect, useRef } from "react";
import { PERIODS, type DipGroup, type Period } from "./types";

type Row = DipGroup & { shown: { change: number | null; price: number | null } };

const SCOPES = ["In baskets", "All"] as const;
const SORTS = ["Falling", "Rising", "A–Z"] as const;

/** The row shows the company's most-dipped token for the chosen period. */
function summarise(g: DipGroup, period: Period): Row["shown"] {
  const worst = [...g.variants].sort(
    (a, b) => (a.change24h ?? Number.POSITIVE_INFINITY) - (b.change24h ?? Number.POSITIVE_INFINITY),
  )[0];
  if (period === "24H") return { change: worst?.change24h ?? g.change["24H"], price: worst?.price ?? g.stockPrice };
  return { change: g.change[period], price: worst?.price ?? g.stockPrice };
}

export function DipsPane({ onPick, onClose, menu, title = "Markets", showFeedLink = true }: { onPick: (symbol: string) => void; onClose: () => void; menu: React.ReactNode; title?: string; showFeedLink?: boolean }) {
  const live = useQuery(api.app.dips, {});
  // Show the last list this device saw at once; the live one replaces it as soon as it arrives.
  const [cached] = useState(() => readLocal<NonNullable<typeof live>>("markets"));
  useEffect(() => {
    if (live) writeLocal("markets", live);
  }, [live]);
  const groups = live ?? cached ?? undefined;
  const [period, setPeriod] = useState<Period>("3D");
  const [scope, setScope] = useState<(typeof SCOPES)[number]>("In baskets");
  const [sort, setSort] = useState<(typeof SORTS)[number]>("Falling");
  const [open, setOpen] = useState<string | null>(null);
  // Rows render 40 at a time; more load as the list nears the bottom (no "Show more" button).
  const PAGE = 40;
  const [limit, setLimit] = useState(PAGE);
  const scroller = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => setLimit(PAGE), [scope, sort, period]);
  const holders = useBasketHolders();

  const rows = useMemo(() => {
    if (!groups) return undefined;
    if (scope === "In baskets" && !holders) return undefined;
    const change = (r: Row) => r.shown.change;
    const list = groups
      .filter((g) => scope === "All" || holders!.has(holdingKey(g.symbol)))
      .map((g) => ({ ...g, shown: summarise(g, period) }));
    if (sort === "A–Z") return list.sort((a, b) => a.symbol.localeCompare(b.symbol));
    const dir = sort === "Falling" ? 1 : -1;
    // Rows without a price change go last either way.
    return list.sort((a, b) => (change(a) ?? dir * Infinity) * dir - (change(b) ?? dir * Infinity) * dir);
  }, [groups, period, scope, sort, holders]);

  const total = rows?.length ?? 0;
  useEffect(() => {
    const target = sentinel.current;
    if (!target || limit >= total) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setLimit((n) => Math.min(total, n + PAGE));
      },
      { root: scroller.current, rootMargin: "600px 0px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [limit, total]);

  return (
    <div className="flex h-full flex-col pt-[env(safe-area-inset-top)]">
      <div className="flex items-center justify-between pt-3.5 pr-2 pl-2.5">
        <div className="flex items-center gap-1.5">
          <div className="flex size-11 shrink-0">{menu}</div>
          <h1 className="font-heading text-[30px] font-semibold tracking-[-0.02em] dark:font-bold">{title}</h1>
        </div>
        {showFeedLink && (
        <motion.button
          type="button"
          onClick={onClose}
          whileTap={{ scale: 0.94 }}
          className="flex h-11 items-center gap-1 px-3 text-sm font-semibold"
        >
          Feed
          <ChevronRight className="size-[18px]" strokeWidth={2} />
        </motion.button>
        )}
      </div>
      <p className="px-5 text-[13px] text-muted-foreground">
        {scope === "In baskets" ? "Stocks held by Cesto's baskets" : "Every stock you can buy on Cesto"}
        {rows ? `, ${rows.length} in all` : ""}. Tap one for its news.
      </p>

      <div className="flex flex-col gap-2 px-5 pt-4">
        <Segmented options={PERIODS} value={period} onChange={setPeriod} label="Period" />
        <div className="flex gap-2">
          <Segmented options={SCOPES} value={scope} onChange={setScope} label="Which stocks" compact />
          <Segmented options={SORTS} value={sort} onChange={setSort} label="Sort" compact className="grow" />
        </div>
      </div>

      <div className="mt-3.5 flex h-7 shrink-0 items-center gap-3 border-b px-5 text-[11px] tracking-[0.06em] text-muted-foreground uppercase">
        <span className="grow">Stock</span>
        <span className="w-16 text-center">7D</span>
        <span className="w-[92px] text-right">{period} · price</span>
      </div>

      <div ref={scroller} className="no-scrollbar min-h-0 grow overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]">
        {rows === undefined ? (
          Array.from({ length: 9 }, (_, i) => (
            <div key={i} className="flex h-16 items-center gap-3 border-b px-5">
              <Skeleton className="size-9 rounded-full" />
              <div className="flex grow flex-col gap-1.5">
                <Skeleton className="h-4 w-16" />
                <Skeleton className="h-3 w-28" />
              </div>
              <Skeleton className="h-5 w-16" />
              <Skeleton className="h-8 w-[92px]" />
            </div>
          ))
        ) : (
          <>
          <ul>
            {rows.slice(0, limit).map((r, i) => {
              const expanded = open === r.symbol;
              return (
                <motion.li
                  key={r.symbol}
                  layout={rows.length <= 80 ? "position" : false}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    layout: { type: "spring", stiffness: 420, damping: 38 },
                    default: { delay: rows.length <= 80 ? Math.min(i, 12) * 0.025 : 0 },
                  }}
                  className="border-b"
                >
                  <motion.button
                    type="button"
                    aria-expanded={expanded}
                    onClick={() => setOpen(expanded ? null : r.symbol)}
                    whileTap={{ backgroundColor: "var(--muted)" }}
                    className="flex min-h-16 w-full items-center gap-3 px-5 text-left"
                  >
                    <Logo src={r.logo} symbol={r.symbol} />
                    <span className="flex min-w-0 grow flex-col gap-0.5">
                      <span className="flex items-center gap-1 text-[15px] font-semibold">
                        {r.symbol}
                        <motion.span animate={{ rotate: expanded ? 180 : 0 }} className="text-muted-foreground">
                          <ChevronDown className="size-3.5" strokeWidth={2.4} />
                        </motion.span>
                      </span>
                      <span className="truncate text-[12.5px] text-muted-foreground">
                        {r.name}
                        {holders?.get(holdingKey(r.symbol))?.length ? `, ${holders.get(holdingKey(r.symbol))!.length} basket${holders.get(holdingKey(r.symbol))!.length === 1 ? "" : "s"}` : ""}
                      </span>
                    </span>
                    <Sparkline values={r.spark} />
                    <span className="flex w-[92px] flex-col items-end gap-0.5">
                      <AnimatePresence mode="popLayout" initial={false}>
                        <motion.span
                          key={period}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={{ duration: 0.18 }}
                          className={`tabular text-[15px] font-semibold ${toneClass(r.shown.change)}`}
                        >
                          {fmtPct(r.shown.change)}
                        </motion.span>
                      </AnimatePresence>
                      <span className="tabular text-[12.5px] text-muted-foreground">{fmtPrice(r.shown.price)}</span>
                    </span>
                  </motion.button>

                  <AnimatePresence initial={false}>
                    {expanded && (
                      <motion.div
                        key="variants"
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ type: "spring", stiffness: 380, damping: 36 }}
                        className="overflow-hidden"
                      >
                        <div className="mx-5 mb-3 rounded-xl bg-muted px-4">
                          {r.variants.map((v) => (
                            <div key={v.mint} className="flex items-center justify-between border-b py-2.5 last:border-b-0">
                              <span className="flex flex-col gap-0.5">
                                <span className="text-sm font-semibold">{v.token}</span>
                                <span className="text-xs text-muted-foreground">{v.issuer}</span>
                              </span>
                              <span className="flex flex-col items-end gap-0.5">
                                <span className="tabular text-sm">{fmtPrice(v.price)}</span>
                                <span className={`tabular text-xs font-semibold ${toneClass(v.change24h)}`}>
                                  {fmtArrowPct(v.change24h)} 24H
                                </span>
                              </span>
                            </div>
                          ))}
                        </div>
                        <motion.button
                          type="button"
                          onClick={() => onPick(r.symbol)}
                          whileTap={{ scale: 0.98 }}
                          className="mx-5 mb-3 flex h-11 w-[calc(100%-40px)] items-center justify-center gap-1.5 rounded-xl border border-input text-sm font-semibold"
                        >
                          {r.symbol} news
                          <ArrowRight className="size-4" strokeWidth={2} />
                        </motion.button>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.li>
              );
            })}
          </ul>
          {rows.length > limit && <div ref={sentinel} aria-hidden className="h-12" />}
          </>
        )}
      </div>
    </div>
  );
}
