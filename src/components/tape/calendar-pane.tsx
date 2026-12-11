import { useEffect, useMemo, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { Segmented } from "./period-toggle";

type CalendarEvent = { title: string; country: string; at: number; impact: string; forecast: string | null; previous: string | null };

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
export function CalendarPane() {
  const [events, setEvents] = useState<CalendarEvent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [where, setWhere] = useState<(typeof WHERE)[number]>("US");
  const [level, setLevel] = useState<(typeof LEVEL)[number]>("Medium+");
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let alive = true;
    fetch("/api/calendar")
      .then(async (res) => {
        const body = (await res.json()) as { events?: CalendarEvent[]; error?: string };
        if (!res.ok || !body.events) throw new Error(body.error ?? `HTTP ${res.status}`);
        return body.events;
      })
      .then((list) => alive && setEvents(list))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : "Could not load the calendar"));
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
    <div className="flex h-full flex-col pt-[env(safe-area-inset-top)]">
      <div className="px-5 pt-5">
        <h1 className="font-heading text-[30px] font-semibold tracking-[-0.02em] dark:font-bold">Calendar</h1>
        <p className="text-[13px] text-muted-foreground">Economic releases this week. Expected is the economists&apos; forecast.</p>
      </div>
      <div className="flex gap-2 px-5 pt-4">
        <Segmented options={WHERE} value={where} onChange={setWhere} label="Country" compact />
        <Segmented options={LEVEL} value={level} onChange={setLevel} label="Impact" compact className="grow" />
      </div>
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
                  <li key={`${e.at}-${i}`} className={cn("grid grid-cols-[52px_1fr_auto] gap-3 border-b px-5 py-3", past && "opacity-50")}>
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
                    <span className="text-right text-xs whitespace-nowrap text-muted-foreground tabular-nums">{until(e.at, now)}</span>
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
