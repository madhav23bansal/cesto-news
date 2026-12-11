"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { animate, motion, useMotionValue, type PanInfo } from "motion/react";
import { DipsPane } from "./dips-pane";
import { BasketsPane } from "./baskets-pane";
import { BottomNav, type Tab } from "./bottom-nav";
import { inSystemZone, lockAxis, turnsPage, wasMultiTouch } from "./gestures";
import { loadBaskets, loadCalendar } from "./baskets-data";
import { CalendarPane } from "./calendar-pane";
import { FeedPane } from "./feed-pane";
import { useUrgentAlerts } from "./urgent-alerts";
import { DetailPane } from "./detail-pane";
import { MenuDrawer } from "./menu-drawer";
import { readBookmarks, toggleBookmark, type StoryCollection } from "./story-library";
import { readStoryLikes, saveStoryLike } from "./story-feedback";
import type { Story } from "./types";

// Panes sit side by side: Markets ← Feed → Detail. Other tabs sit on top of them.
const DIPS = 0;
const FEED = 1;
const DETAIL = 2;
const SPRING = { type: "spring", stiffness: 380, damping: 40, mass: 0.9 } as const;

function useWidth(ref: React.RefObject<HTMLElement | null>) {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, [ref]);
  return width;
}

export function TapeApp({ initialStory }: { initialStory: string | null }) {
  const [tab, setTab] = useState<Tab>("news");
  const [pane, setPane] = useState(FEED);
  const [filter, setFilter] = useState<string | null>(null);
  const [collection, setCollection] = useState<StoryCollection | null>(null);
  const [bookmarks, setBookmarks] = useState(readBookmarks);
  const [likes, setLikes] = useState(readStoryLikes);
  const [active, setActive] = useState<Story | null>(null);
  const [detailSymbol, setDetailSymbol] = useState<string | null>(null);
  const [detailStoryId, setDetailStoryId] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ id: string } | null>(() => initialStory ? { id: initialStory } : null);
  const alerts = useUrgentAlerts();
  const openStory = useCallback((id: string) => {
    setFocus({ id });
    setFilter(null);
    setCollection(null);
    setTab("news");
    setPane(FEED);
  }, []);
  // Show one company's news in the feed (from Markets or a basket's holdings).
  const showSymbol = useCallback((symbol: string) => {
    setFocus(null);
    setFilter(symbol);
    setCollection(null);
    setTab("news");
    setPane(FEED);
  }, []);
  const changeTab = useCallback((next: Tab) => {
    if (next === "saved") {
      setFocus(null);
      setFilter(null);
      setCollection("bookmarked");
      setPane(FEED);
    } else if (next === "news" && tab === "saved") {
      setCollection(null);
    }
    if (typeof navigator !== "undefined") navigator.vibrate?.(4);
    setTab(next);
  }, [tab]);
  const swiperShown = tab === "news" || tab === "saved";
  // Fetch Baskets and Calendar quietly once the feed is up, so those tabs open instantly.
  useEffect(() => {
    const warm = () => {
      loadBaskets().catch(() => {});
      loadCalendar().catch(() => {});
    };
    const w = window as Window & { requestIdleCallback?: (cb: () => void) => number };
    if (w.requestIdleCallback) w.requestIdleCallback(warm);
    else setTimeout(warm, 1500);
  }, []);
  // `?tab=markets` (or baskets, calendar, saved) opens that section directly.
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get("tab");
    if (wanted === "markets" || wanted === "baskets" || wanted === "calendar" || wanted === "saved") changeTab(wanted);
    // Only on first load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const handle = (event: MessageEvent) => {
      if (event.data?.type === "open-story" && typeof event.data.id === "string") openStory(event.data.id);
    };
    navigator.serviceWorker?.addEventListener("message", handle);
    return () => navigator.serviceWorker?.removeEventListener("message", handle);
  }, [openStory]);

  const frame = useRef<HTMLDivElement>(null);
  const width = useWidth(frame);
  const x = useMotionValue(0);
  const paneRef = useRef(pane);
  useLayoutEffect(() => {
    paneRef.current = pane;
  }, [pane]);

  const maxPane = active ? DETAIL : FEED;

  // Jump into place on first measure and on resize. Animate when the pane changes.
  useLayoutEffect(() => {
    if (width) x.jump(-paneRef.current * width);
  }, [width, x]);
  useEffect(() => {
    if (!width) return;
    const controls = animate(x, -pane * width, SPRING);
    return () => controls.stop();
  }, [pane, width, x]);

  const go = useCallback(
    (next: number) => {
      const target = Math.max(DIPS, Math.min(maxPane, next));
      if (target === DETAIL && active) {
        setDetailSymbol(active.symbol);
        setDetailStoryId(active.id);
      }
      if (target !== paneRef.current && typeof navigator !== "undefined") navigator.vibrate?.(6);
      setPane(target);
      if (target === paneRef.current) animate(x, -target * width, SPRING);
    },
    [maxPane, active, width, x],
  );

  // Switch panes only on a clearly sideways swipe: at least twice as much sideways as vertical movement,
  // and either a third of the screen or a fast flick that also travelled 48 px. Vertical scrolling with a
  // little wobble no longer opens Markets or the detail screen.
  const dragStart = useRef({ at: 0, ignore: false });
  const onDragStart = (_: unknown, info: PanInfo) => {
    // Swipes from the screen edges (iOS back swipe) or the home-indicator strip are left to the system.
    dragStart.current = { at: Date.now(), ignore: inSystemZone(info.point.x - info.offset.x, info.point.y - info.offset.y, true) };
  };
  const onDragEnd = (event: PointerEvent | MouseEvent | TouchEvent, info: PanInfo) => {
    const dx = info.offset.x;
    const ignore = dragStart.current.ignore || event.type === "pointercancel" || wasMultiTouch();
    const sideways = lockAxis(dx, info.offset.y) === "x";
    let next = pane;
    if (!ignore && sideways && turnsPage(dx, info.velocity.x, Date.now() - dragStart.current.at, width, 0.5)) next = dx < 0 ? pane + 1 : pane - 1;
    go(next);
  };

  // Left and right arrow keys on desktop.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest("dialog[open]")) return;
      if (e.key === "ArrowLeft") go(paneRef.current - 1);
      if (e.key === "ArrowRight") go(paneRef.current + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go]);

  const onActive = useCallback((s: Story | null) => setActive(s), []);

  return (
    <main className="fixed inset-0 flex w-full justify-center bg-background">
      <div className="flex h-full w-full max-w-[480px] flex-col bg-background sm:border-x">
      <div ref={frame} className="relative min-h-0 w-full grow overflow-hidden">
        {tab === "markets" && (
          <div className="absolute inset-0 z-10 bg-background">
            <DipsPane
              title="Markets"
              showFeedLink={false}
              menu={<MenuDrawer alerts={alerts} onOpenCollection={(value) => {
                setFocus(null);
                setFilter(null);
                setCollection(value);
                setTab(value === "bookmarked" ? "saved" : "news");
                setPane(FEED);
              }} />}
              onPick={showSymbol}
              onClose={() => changeTab("news")}
            />
          </div>
        )}
        {tab === "baskets" && <div className="absolute inset-0 z-10 bg-background"><BasketsPane onPickSymbol={showSymbol} /></div>}
        {tab === "calendar" && <div className="absolute inset-0 z-10 bg-background"><CalendarPane onOpenStory={openStory} /></div>}
        <motion.div
          className="flex h-full"
          style={{ x, width: width ? width * 3 : "300%", opacity: width ? 1 : 0, visibility: swiperShown ? "visible" : "hidden" }}
          inert={!swiperShown}
          drag="x"
          dragDirectionLock
          dragConstraints={{ left: -maxPane * width, right: 0 }}
          dragElastic={0.08}
          dragMomentum={false}
          onDragStart={onDragStart}
          onDragEnd={onDragEnd}
        >
          <section aria-label="Markets" inert={pane !== DIPS} className="h-full shrink-0" style={{ width: width || "33.333%" }}>
            {/* Mounted only while on screen: the list is large and live, so keeping it behind the feed slowed the app. */}
            {pane === DIPS && swiperShown && (
            <DipsPane
              title="Markets"
              menu={pane === DIPS && <MenuDrawer alerts={alerts} onOpenCollection={(value) => {
                setFocus(null);
                setFilter(null);
                setCollection(value);
                go(FEED);
              }} />}
              onPick={(symbol) => {
                setFocus(null);
                setFilter(symbol);
                setCollection(null);
                go(FEED);
              }}
              onClose={() => go(FEED)}
            />
            )}
          </section>
          <section aria-label="Stories" inert={pane !== FEED} className="h-full shrink-0" style={{ width: width || "33.333%" }}>
            <FeedPane
              key={collection ?? filter ?? "all"}
              filter={filter}
              focus={focus}
              visible={pane === FEED}
              collection={collection}
              bookmarks={bookmarks}
              likes={likes}
              onLike={(story, liked) => setLikes(saveStoryLike(story, liked, story.savedIds))}
              onToggleBookmark={(story) => setBookmarks(toggleBookmark(story.id, story.savedIds))}
              onClearFilter={() => {
                setFilter(null);
                setCollection(null);
                if (tab === "saved") setTab("news");
              }}
              onActive={onActive}
              onOpenDetail={() => go(DETAIL)}
            />
          </section>
          <section aria-label="Stock detail" inert={pane !== DETAIL} className="h-full shrink-0" style={{ width: width || "33.333%" }}>
            <DetailPane
              symbol={detailSymbol}
              storyId={detailStoryId}
              visible={pane === DETAIL}
              onBack={() => go(FEED)}
              onCompanyNews={(symbol) => {
                setFocus(null);
                setFilter(symbol);
                setCollection(null);
                go(FEED);
              }}
            />
          </section>
        </motion.div>
      </div>
      <BottomNav tab={tab} onChange={changeTab} />
      </div>
    </main>
  );
}
