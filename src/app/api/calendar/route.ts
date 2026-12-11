// This week's economic calendar from ForexFactory's free weekly export (Sunday to Saturday).
// The export blocks readers who fetch it more than a few times in five minutes, and then answers HTTP 200 with an HTML
// page instead of JSON, so this route caches it for an hour at Vercel's edge and checks the body is really JSON.
// The export has no released ("actual") numbers.
type FfEvent = { title: string; country: string; date: string; impact: string; forecast: string; previous: string };

export async function GET() {
  try {
    const res = await fetch("https://nfs.faireconomy.media/ff_calendar_thisweek.json", {
      headers: { "user-agent": "Mozilla/5.0 (compatible; CestoNews/1.0)" },
      signal: AbortSignal.timeout(15_000),
      next: { revalidate: 3600 },
    });
    const body = await res.text();
    let events: FfEvent[];
    try {
      events = JSON.parse(body) as FfEvent[];
    } catch {
      throw new Error("ForexFactory is rate limiting; try again in a few minutes");
    }
    if (!res.ok || !Array.isArray(events)) throw new Error(`ForexFactory ${res.status}`);
    const list = events
      .map((e) => ({ title: e.title, country: e.country, at: Date.parse(e.date), impact: e.impact, forecast: e.forecast || null, previous: e.previous || null }))
      .filter((e) => Number.isFinite(e.at))
      .sort((a, b) => a.at - b.at);
    return Response.json({ events: list }, { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=600" } });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Could not load the calendar" }, { status: 502 });
  }
}
