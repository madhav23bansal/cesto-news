import { useEffect, useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronRight, X } from "lucide-react";
import { api } from "@convex/_generated/api";
import { guideFor } from "./calendar-guide";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { Segmented } from "./period-toggle";
import { cachedCalendar, loadCalendar, type CalendarEvent } from "./baskets-data";


const WHERE = ["US", "All"] as const;
const LEVEL = ["High", "Medium+", "All"] as const;
const IMPACT_COLOR: Record<string, string> = { High: "bg-down", Medium: "bg-amber-500", Low: "bg-muted-foreground/40", Holiday: "bg-muted-foreground/40" };

const dayLabel = (ms: number) => new Date(ms).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" });
const time = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
function until(ms: number, now: number) {
  const m = Math.round((ms - now) / 60_000);
  if (m < -30) return "Done";
  if (m <= 0) return "Now";
  if (m < 60) return `In ${m} min`;
  if (m < 24 * 60) return `In ${Math.floor(m / 60)} h ${m % 60} min`;
  return `In ${Math.round(m / 1440)} days`;
}

/** This week's economic events from ForexFactory, in the reader's own time zone. */
export function CalendarPane({ onOpenStory }: { onOpenStory: (id: string) => void }) {
  const [events, setEvents] = useState<CalendarEvent[] | null>(cachedCalendar);
  const [error, setError] = useState<string | null>(null);
  const [where, setWhere] = useState<(typeof WHERE)[number]>("US");
  const [level, setLevel] = useState<(typeof LEVEL)[number]>("Medium+");
  const [now, setNow] = useState(() => Date.now());
  const [picked, setPicked] = useState<CalendarEvent | null>(null);

  useEffect(() => {
    let alive = true;
    loadCalendar()
      .then((list) => alive && setEvents(list))
      .catch((e: unknown) => alive && !cachedCalendar() && setError(e instanceof Error ? e.message : "Could not load the calendar"));
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  const days = useMemo(() => {
    if (!events) return [];
    const allowed = level === "High" ? ["High"] : level === "Medium+" ? ["High", "Medium"] : ["High", "Medium", "Low", "Holiday"];
    const list = events.filter((e) => allowed.includes(e.impact) && (where === "All" || e.country === "USD" || e.country === "All"));
    const map = new Map<string, CalendarEvent[]>();
    for (const e of list) map.set(dayLabel(e.at), [...(map.get(dayLabel(e.at)) ?? []), e]);
    return [...map.entries()];
  }, [events, where, level]);
  const today = dayLabel(now);

  return (
    <div className="relative flex h-full flex-col pt-[env(safe-area-inset-top)]">
      <div className="px-5 pt-5">
        <h1 className="font-heading text-[30px] font-semibold tracking-[-0.02em] dark:font-bold">Calendar</h1>
        <p className="text-[13px] text-muted-foreground">Economic releases this week. Expected is the economists&apos; forecast.</p>
      </div>
      <div className="flex gap-2 px-5 pt-4">
        <Segmented options={WHERE} value={where} onChange={setWhere} label="Country" compact />
        <Segmented options={LEVEL} value={level} onChange={setLevel} label="Impact" compact className="grow" />
      </div>
      <AnimatePresence>{picked && <EventSheet event={picked} now={now} onClose={() => setPicked(null)} onOpenStory={onOpenStory} />}</AnimatePresence>
      <div className="no-scrollbar mt-3 min-h-0 grow overflow-y-auto overscroll-contain pb-4">
        {error && <p className="px-5 py-8 text-sm text-muted-foreground">{error}</p>}
        {!events && !error && Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="mx-5 my-3 h-12" />)}
        {events && days.length === 0 && <p className="px-5 py-8 text-sm text-muted-foreground">No events match. Try All countries or All impact. Next week&apos;s list appears on Sunday.</p>}
        {days.map(([day, list]) => (
          <section key={day} aria-label={day}>
            <h2 className="sticky top-0 z-10 border-b bg-background/95 px-5 py-2 text-[13px] font-semibold backdrop-blur">
              {day}{day === today && <span className="ml-2 font-normal text-muted-foreground">Today</span>}
            </h2>
            <ul>
              {list.map((e, i) => {
                const past = e.at < now - 30 * 60_000;
                return (
                  <li key={`${e.at}-${i}`} className="border-b">
                    <button type="button" onClick={() => setPicked(e)} className={cn("grid w-full grid-cols-[52px_1fr_auto] gap-3 px-5 py-3 text-left active:bg-muted", past && "opacity-50")}>
                    <span className="text-[13px] font-semibold tabular-nums">{time(e.at)}</span>
                    <span className="min-w-0">
                      <span className="flex items-center gap-2 text-[14px] font-medium">
                        <span className={cn("size-2 shrink-0 rounded-full", IMPACT_COLOR[e.impact] ?? "bg-muted")} title={`${e.impact} impact`} />
                        <span className="truncate">{e.country !== "USD" && <span className="text-muted-foreground">{e.country} </span>}{e.title}</span>
                      </span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        {e.impact} impact{e.forecast ? `, expected ${e.forecast}` : ""}{e.previous ? `, last ${e.previous}` : ""}
                      </span>
                    </span>
                    <span className="flex items-center gap-1 text-right text-xs whitespace-nowrap text-muted-foreground tabular-nums">{until(e.at, now)}<ChevronRight className="size-3.5" aria-hidden /></span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

const num = (v: string | null) => {
  if (!v) return null;
  const n = parseFloat(v.replace(/[^0-9.+-]/g, ""));
  return Number.isFinite(n) ? n : null;
};

/** What an event is, what to expect, what a surprise usually does, and related news from the feed. */
function EventSheet({ event, now, onClose, onOpenStory }: { event: CalendarEvent; now: number; onClose: () => void; onOpenStory: (id: string) => void }) {
  const guide = guideFor(event.title);
  const stories = useQuery(api.app.feed, {});
  const related = (stories ?? [])
    .filter((s) => guide.words.some((w) => `${s.title} ${s.summary}`.toLowerCase().includes(w)))
    .slice(0, 4);
  const f = num(event.forecast);
  const p = num(event.previous);
  const change = f !== null && p !== null && f !== p ? (f > p ? "higher than last time" : "lower than last time") : f !== null && p !== null ? "the same as last time" : null;
  const ny = new Date(event.at).toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
  return (
    <motion.div className="absolute inset-0 z-30 flex flex-col justify-end" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-black/50" />
      <motion.section
        role="dialog"
        aria-label={event.title}
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ type: "spring", stiffness: 420, damping: 40 }}
        className="relative max-h-[85%] overflow-y-auto overscroll-contain rounded-t-2xl border-t bg-background px-5 pt-4 pb-[calc(20px+env(safe-area-inset-bottom))]"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-muted-foreground/30" aria-hidden />
        <button type="button" onClick={onClose} aria-label="Close" className="absolute top-3 right-3 flex size-9 items-center justify-center rounded-full text-muted-foreground">
          <X className="size-5" />
        </button>
        <p className="text-xs text-muted-foreground">
          {dayLabel(event.at)}, {time(event.at)} ({ny} New York) · {until(event.at, now)}
        </p>
        <h2 className="mt-1 pr-8 font-heading text-[22px] leading-tight font-semibold">{event.title}</h2>
        <p className="mt-1 text-[13px] text-muted-foreground">{event.country === "USD" ? "United States" : event.country}, {event.impact.toLowerCase()} impact</p>

        <p className="mt-4 text-[15px] leading-relaxed">{guide.what}</p>
        <p className="mt-2 text-[14px] leading-relaxed text-foreground-2">{guide.why}</p>

        {(event.forecast || event.previous) && (
          <div className="mt-4 grid grid-cols-2 gap-2">
            <div className="rounded-xl border p-3">
              <div className="text-xs text-muted-foreground">Expected</div>
              <div className="mt-0.5 text-lg font-semibold tabular-nums">{event.forecast ?? "–"}</div>
            </div>
            <div className="rounded-xl border p-3">
              <div className="text-xs text-muted-foreground">Last time</div>
              <div className="mt-0.5 text-lg font-semibold tabular-nums">{event.previous ?? "–"}</div>
            </div>
            {change && <p className="col-span-2 text-xs text-muted-foreground">Economists expect it {change}.</p>}
          </div>
        )}

        <h3 className="mt-5 text-[13px] font-semibold">If it comes in higher than expected</h3>
        <p className="mt-1 text-[14px] leading-relaxed text-foreground-2">{guide.higher}</p>
        <h3 className="mt-3 text-[13px] font-semibold">If it comes in lower than expected</h3>
        <p className="mt-1 text-[14px] leading-relaxed text-foreground-2">{guide.lower}</p>
        <p className="mt-2 text-xs text-muted-foreground">Typical market reactions, not a prediction.</p>

        {related.length > 0 && (
          <>
            <h3 className="mt-5 text-[13px] font-semibold">Related news</h3>
            <ul className="mt-1">
              {related.map((s) => (
                <li key={s.id}>
                  <button type="button" onClick={() => onOpenStory(s.id)} className="flex w-full items-center gap-2 border-b py-2.5 text-left text-[14px]">
                    <span className="min-w-0 grow">{s.title}</span>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </motion.section>
    </motion.div>
  );
}
