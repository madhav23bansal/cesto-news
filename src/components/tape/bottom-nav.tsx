import { motion } from "motion/react";
import { Bookmark, CalendarDays, Newspaper, ShoppingBasket } from "lucide-react";
import { cn } from "@/lib/utils";

export type Tab = "news" | "markets" | "baskets" | "calendar" | "saved";

const TABS = [
  { id: "news", label: "News", Icon: Newspaper },
  { id: "baskets", label: "Baskets", Icon: ShoppingBasket },
  { id: "calendar", label: "Calendar", Icon: CalendarDays },
  { id: "saved", label: "Saved", Icon: Bookmark },
] as const;

/** The app's sections (Markets is reached by swiping right on News). The active one is marked in ink with a short bar above its icon. */
export function BottomNav({ tab, onChange }: { tab: Tab; onChange: (tab: Tab) => void }) {
  return (
    <nav aria-label="Sections" className="shrink-0 border-t bg-background pb-[env(safe-area-inset-bottom)]">
      <ul className="grid h-14 grid-cols-4">
        {TABS.map(({ id, label, Icon }) => {
          const active = tab === id;
          return (
            <li key={id} className="relative">
              {active && (
                <motion.span
                  layoutId="nav-mark"
                  aria-hidden
                  className="absolute top-0 left-1/2 h-[3px] w-6 -translate-x-1/2 rounded-b-full bg-foreground"
                  transition={{ type: "spring", stiffness: 500, damping: 40 }}
                />
              )}
              <button
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => onChange(id)}
                className={cn(
                  "flex size-full flex-col items-center justify-center gap-0.5 text-[11px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active ? "text-foreground" : "text-muted-foreground",
                )}
              >
                <Icon className="size-[22px]" strokeWidth={active ? 2.1 : 1.6} aria-hidden />
                {label}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
