import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, ExternalLink } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { fmtPct, toneClass } from "@/lib/format";
import { Logo } from "./logo";

import { cachedBaskets, loadBaskets, type Basket } from "./baskets-data";

/** Cesto's live baskets, their 7-day return and what they hold. Tapping a stock opens its news. */
export function BasketsPane({ onPickSymbol }: { onPickSymbol: (symbol: string) => void }) {
  const sortByWeek = (list: Basket[]) => [...list].sort((a, b) => (b.return7d ?? -999) - (a.return7d ?? -999));
  const [baskets, setBaskets] = useState<Basket[] | null>(() => {
    const cached = cachedBaskets();
    return cached ? sortByWeek(cached) : null;
  });
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    loadBaskets()
      .then((list) => alive && setBaskets(sortByWeek(list)))
      .catch((e: unknown) => alive && !cachedBaskets() && setError(e instanceof Error ? e.message : "Could not load baskets"));
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="flex h-full flex-col pt-[env(safe-area-inset-top)]">
      <div className="px-5 pt-5">
        <h1 className="font-heading text-[30px] font-semibold tracking-[-0.02em] dark:font-bold">Baskets</h1>
        <p className="text-[13px] text-muted-foreground">Every live Cesto basket, best week first. Tap one to see what it holds.</p>
      </div>
      <div className="mt-3 flex h-7 shrink-0 items-center gap-3 border-b px-5 text-[11px] text-muted-foreground">
        <span className="grow">Basket</span>
        <span className="w-[68px] text-right">30 days</span>
        <span className="w-[68px] text-right">7 days</span>
        <span className="w-4" aria-hidden />
      </div>
      <div className="no-scrollbar min-h-0 grow overflow-y-auto overscroll-contain">
        {error && <p className="px-5 py-8 text-sm text-muted-foreground">{error}. Pull down or reopen the tab to try again.</p>}
        {!baskets && !error && Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="flex h-16 items-center gap-3 border-b px-5">
            <Skeleton className="size-10 rounded-lg" />
            <div className="flex grow flex-col gap-1.5"><Skeleton className="h-4 w-32" /><Skeleton className="h-3 w-48" /></div>
          </div>
        ))}
        {baskets?.map((b) => {
          const expanded = open === b.slug;
          return (
            <div key={b.slug} className="border-b">
              <button type="button" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : b.slug)} className="flex min-h-16 w-full items-center gap-3 px-5 py-2.5 text-left">
                {b.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- basket covers from Cesto's image host
                  <img src={b.logoUrl} alt="" loading="lazy" className="size-10 shrink-0 rounded-lg object-cover" />
                ) : <Logo src={null} symbol={b.name} className="size-10 rounded-lg" />}
                <span className="min-w-0 grow">
                  <span className="block truncate text-[15px] font-semibold">{b.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{b.description}</span>
                </span>
                <span className={`w-[68px] text-right text-[13px] whitespace-nowrap tabular-nums ${toneClass(b.return30d)}`}>{fmtPct(b.return30d)}</span>
                <span className={`w-[68px] text-right text-[13px] font-semibold whitespace-nowrap tabular-nums ${toneClass(b.return7d)}`}>{fmtPct(b.return7d)}</span>
                <ChevronDown className={`size-4 shrink-0 text-muted-foreground transition-transform ${expanded ? "rotate-180" : ""}`} aria-hidden />
              </button>
              <AnimatePresence initial={false}>
                {expanded && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
                    <ul className="px-5 pb-2">
                      {b.holdings.map((h) => (
                        <li key={h.symbol}>
                          <button type="button" disabled={!h.stock} onClick={() => onPickSymbol(h.symbol)} className="grid w-full grid-cols-[64px_1fr_44px] items-center gap-3 py-1.5 text-left text-[13px] disabled:cursor-default">
                            <span className="font-semibold">{h.symbol}</span>
                            <span className="flex min-w-0 items-center gap-2">
                              <span className="h-1.5 rounded-full bg-foreground/70" style={{ width: `${Math.max(4, h.weight * 2.2)}px` }} aria-hidden />
                              <span className="truncate text-muted-foreground">{h.name}</span>
                            </span>
                            <span className="text-right tabular-nums">{h.weight}%</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                    <div className="flex items-center justify-end px-5 pb-4">
                      <a href={`https://app.cesto.co/product/${b.slug}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold text-foreground">
                        Open in Cesto <ExternalLink className="size-3.5" aria-hidden />
                      </a>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </div>
    </div>
  );
}
