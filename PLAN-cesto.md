# Tape for Cesto: plan

Status (2026-12-11): **Phase 0 done.** Production live at https://cesto-news.vercel.app (Vercel `cesto-news`, personal
scope) on Convex `cesto-news` (crons on); dev on `cesto-news-dev` (crons off). Phases 1, 2, 6 next; 3-5 on hold. Not committed yet:
`vercel.json`, `AGENTS.md` change, this plan, `.claude/skills/team-convex/`. Vercel is not connected to GitHub yet (deploys
come from `vercel deploy --prod` on the laptop).
`~/Documents/lomen/cesto-news`. It is a starting point only: no upstream remote, we never merge back (owner, 2026-12-11). The earlier local news desk
(`~/Documents/lomen/cesto-news-desk`) is stopped and kept only as research: its source audit, prompts, Telegram
template and model order are reused below.

---

## 1. What tape already has (read from the code, 3 commits, ~5,800 lines)

| Area | What it does | Where |
|---|---|---|
| App | Next.js 16 PWA, mobile first. Feed of AI story cards (swipe), Dips list, stock Detail screen | `src/components/tape/*` |
| Backend | Convex: database, live queries, crons, Node actions | `convex/` |
| Universe | US stocks that have a Solana token (xStocks + Backpack, ≥ $10k liquidity), synced daily | `convex/market.ts` `syncUniverse` |
| News in | Per stock, in rotation every 30 s: Alpaca (with key), Yahoo search (`yahoo-finance2`), SEC EDGAR filings (with contact email) | `convex/news.ts`, `lib/sec.ts` |
| AI card | One card per event per stock: plain title (≤ 12 words), 40-60 word summary, 1-3 up/down bullets, impact 1-5, sentiment, priority (low/medium/high/urgent), topic, level (Filing / Report / Unconfirmed). Strict JSON schema. Model + comma-separated fallback list | `convex/ai.ts` |
| Event merging | A new article is matched to an existing event and the card is rewritten with the combined evidence | `convex/ai.ts`, `lib/events.ts` |
| Coverage | Every source of an event: site, headline, link, level, published time, which provider delivered it and when | `schema.ts` `coverageSource` |
| Reaction | Price at publication (`referencePrice`), stock splits handled | `lib/yahoo.ts`, `lib/splits.ts` |
| Prices | Yahoo quotes every 2 min, daily closes, key stats (incl. next earnings date), Jupiter token prices every 1 min | `convex/market.ts` |
| Alerts | Web Push by severity (iOS needs Home Screen install) | `convex/alerts.ts`, `alertDelivery.ts` |
| Extra | Optional second classifier ("JEV" via OpenRouter) in shadow mode, share images | `lib/jev.ts`, `src/app/share-image` |

**This already solves part of what we built by hand:** coverage list with links and times, event merging, model fallback,
Yahoo without the 429 problem (`yahoo-finance2` handles Yahoo's cookie and crumb), price at the time of the news.

## 2. What it lacks for our use case

1. **Macro and world news** not tied to one stock (Fed, Trump, tariffs, Iran–US, oil, crypto market). Tape only asks
   "what's new for NVDA?".
2. **Cesto baskets.** Its universe is xStocks/Backpack tokens, not our 21 baskets (Ondo tokens + crypto) and their weights.
3. **"What could happen next"**: scenarios with odds and **which baskets each one hurts or helps**, and why.
4. **Calendar** of upcoming events (Fed, CPI, jobs, earnings of our holdings, political and war deadlines).
5. **Telegram group** alerts and a "send this story to Telegram" button (it has Web Push only).
6. **Desktop briefing** for a daily check (it is a phone swipe feed).
7. **Crypto news** (BTC, SOL and the Solana tokens our baskets hold).
8. **Market strip** of the few things that move our baskets (S&P, Nasdaq, 10Y, oil, gold, BTC, SOL).

## 3. What we bring from our research

| From the old desk | Use in tape |
|---|---|
| Source audit: 30 free feeds that work (Google News topic queries incl. Bloomberg/Reuters headlines, WSJ, MarketWatch, FT, CNBC, Benzinga, Investing.com, Seeking Alpha, Fed, White House, Federal Register, BLS, Business Wire, Truth Social mirror, The Block, Cointelegraph, Decrypt) | New macro + crypto news stream (§5 Phase 2) |
| Analysis prompt: plain headline, what happened, why it matters, 2-3 scenarios with odds **and the reason for each %**, effect on each basket with the reason (naming holdings and weights), watch next, proves wrong | New "impact" step for high-priority stories |
| Impact bands in words (Market shock / Big / Notable / Minor) and the legend line | Card and briefing UI |
| Telegram template (band, headline, what happened, why, scenarios, our baskets, watch, coverage + links), manual send button, max 4 alerts per round | Telegram for the group |
| Model order (tested on our gateway 2026-12-11): fast = gemini-4-hydrogen-low → gpt-6.1-terra → grok-4.7-build-fast → gpt-6-luna; strong = claude-opus-5-5 → gemini-4-hydrogen-high → gpt-6.1-sol → grok-4.7. Never: gemini-3.8-flash-tiered (answers "Verify your account" as text), gpt-6-chat-thinking, gpt-6-sol | `LLM_MODEL` / `LLM_FALLBACK_MODEL`, plus a second pair for the strong step |
| ForexFactory: weekly JSON once an hour, no "actual" values, rate-limit answer comes back as HTTP 200 HTML | Calendar |
| Basket sync from `api.cesto.co/products` + `/v1/tokens` (holdings, weights, 7d/30d returns) | Basket layer |
| Dashboard layout (briefing, story panel with Summary / Sources / Send to Telegram) | Desktop route |

## 4. Hosting: our own Convex projects on the team server + our own Vercel

Uses the `team-convex` skill (`.claude/skills/team-convex/SKILL.md`). **Never** touch Viral's `tape` / `tape-dev` projects or
Vercel `tape-news` (`news.thefriday.xyz`).

**Convex projects (new, from scratch):**
- `cesto-news-dev`: development. Local `.env.local` points here. Browsers see logs.
- `cesto-news`: production. Its two lines live only in `.env.prod.local` (gitignored) and in Vercel's production env.
- Created by me through the portal API once `CONVEX_PORTAL_TOKEN` is set (5 projects a day per token).

**Setup steps (Phase 0):**
1. Owner: create a portal token (see §7), add it to `~/.zshrc`.
2. Me: create `cesto-news-dev` → lines go into `.env.local` (key never printed).
3. `npm install`, `npx convex dev --once` (pushes functions, writes `NEXT_PUBLIC_CONVEX_URL`).
4. `npx convex env set ...` for every name in §6 (dev first, values never printed).
5. `npx convex run market:syncUniverse`, then `npm run dev` and check the feed fills.
6. Me, with the owner's OK: create `cesto-news` (production), deploy functions, set its env.
7. **Vercel:** new project `cesto-news` from the fork (`vercel link` / GitHub import under the owner's account `madhav23bansal`).
   - Production env: `CONVEX_SELF_HOSTED_URL`, `CONVEX_SELF_HOSTED_ADMIN_KEY` (secret).
   - Preview env: `NEXT_PUBLIC_CONVEX_URL` = the dev project's client URL.
   - Build command: `if [ "$VERCEL_ENV" = production ]; then npx convex deploy --cmd 'npm run build'; else npm run build; fi`
   - Domain: Vercel's default first; a Cesto subdomain later if wanted.
8. Repo housekeeping: rewrite `AGENTS.md` "Tape releases" so agents release to **our** projects, not Viral's; remove the
   `.vercelignore`d secrets assumptions that name his server.

**Known constraints of the team server:** one Mumbai box, no backups for us (export with `npx convex export`), no usage
page, per-function limits as Convex's free plan. Tape's crons run every 30 s to 2 min, so watch CPU on the shared box.

## 5. Build phases (each ships on its own)

**Phase 0: run tape unchanged on our own Convex + Vercel** (§4). Done when the feed, Dips and Detail work at our URL.

**Phase 1: Cesto universe and baskets.**
- New table `baskets` (slug, name, version, holdings with symbol/mint/weight/stock ticker, 7d/30d return), synced hourly
  from `api.cesto.co`.
- Assets to watch = every stock our baskets hold (from Ondo tickers) ∪ the existing xStocks/Backpack list (decision Q3).
- Crypto assets (BTC, SOL, JUP, …) as a second asset kind, news from crypto feeds.
- Done when a story card can say "in AI Leaders (NVDA 15%)".

**Phase 2: macro and world news stream.**
- New action reading the free feeds from §3 every 15 min; items without a ticker become `scope: "macro"` stories with a
  category (US markets, Fed & macro, Trump & policy, Geopolitics & war, Crypto, Earnings & companies, Filings).
- Reuse tape's event merging and coverage for macro stories too.
- Done when the Fed decision, a Trump tariff post and an Iran headline each appear as one merged story with all outlets.

**Phase 3 (ON HOLD, owner 2026-12-11): impact on baskets + "what could happen next".**
- For stories at priority high/urgent (or macro importance ≥ 70): a second AI step with the strong model chain writes
  scenarios (odds + why), basket effects with reasons, watch next, proves wrong, and a plain headline.
- New fields on `stories` (all optional, so the schema push never breaks old rows).
- Card shows "▼ Hurts 3: AI Leaders, Capitol Gains… · ▲ Helps 1: AI Bubble Hedge" and the most likely outcome.

**Phase 4 (ON HOLD, owner 2026-12-11): Telegram group.**
- Convex env `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` (-5391102666, group "News", bot @cesto_news_bot).
- Auto-send: high impact AND hits a basket, or market shock; max 4 per round; same template as §3.
- "Send to Telegram" button with a preview on every story (Convex action, so the token stays server-side).
- Keep Web Push as is.

**Phase 5 (ON HOLD, owner 2026-12-11): desktop briefing (`/desk`).**
- Market strip (7 tiles with "drives" line and time period), top stories, baskets under news pressure (with 7d return),
  next 48 h calendar, story × basket map, story panel (Summary / Sources / Send to Telegram).
- Live via Convex `useQuery` (no polling), "Fetch now" calls an action that runs the news jobs once.
- The phone feed stays as it is, with the basket line added to each card.

**Phase 6: calendar and odds.**
- ForexFactory weekly JSON (hourly), earnings dates of our holdings (tape's key stats already store `earningsDate`),
  FOMC dates; Polymarket and Kalshi odds matched to stories and events (free; test from the Convex server, Jio blocks them
  on the laptop).

**Later: self-check.** Tape already stores the price at publication, so scoring "did the most likely scenario happen" after
1/7/30 days is cheap. Show the hit rate next to the AI's odds.

## 6. Environment variables

**Convex (set with `npx convex env set`, per project; values never committed):**

| Name | Value / source | Needed |
|---|---|---|
| `LLM_BASE_URL` | `https://models.dehold.co` (tape adds `/v1` for OpenAI-style calls) | yes |
| `LLM_API_KEY` | our gateway key | yes |
| `LLM_MODEL` | `gpt-6.1-terra` (tape allows the first model 15 s; hydrogen-low often ran over on 2026-12-11) | yes |
| `LLM_FALLBACK_MODEL` | `gemini-4-hydrogen-low,grok-4.7-build-fast,gpt-6-luna` | yes |
| `ALPACA_KEY_ID`, `ALPACA_SECRET_KEY` | owner's free Alpaca account (already have) | optional |
| `SEC_CONTACT_EMAIL` | `madhav@cesto.co` | yes (filings) |
| `JUPITER_API_KEY` | Cesto key (first of `JUPITER_API_KEYS`); **required**: the keyless API rate-limits the universe sync | yes |
| `FINNHUB_API_KEY`, `MASSIVE_API_KEY` | none yet; fallbacks only | optional |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | generate with `npx web-push generate-vapid-keys`; subject `mailto:madhav@cesto.co` | for Web Push |
| `TAPE_CRONS_ENABLED` | `false` on dev unless testing, unset/true on prod | yes |
| New (Phase 1-4): `CESTO_API_URL`, `LLM_STRONG_MODEL`, `LLM_STRONG_FALLBACK_MODEL`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `TELEGRAM_SEND` | as in §3 / §5 | later |

**`.env` (gitignored, mode 600):** holds every credential above as the single source; pushed to each Convex project with
`npx convex env set`. Filled 2026-12-11: gateway, models, Alpaca, SEC contact, VAPID, Telegram, Cesto API.

**Local files (gitignored):** `.env.local` (dev project's two lines + `NEXT_PUBLIC_CONVEX_URL`), `.env.prod.local`
(production project's two lines).

**Vercel:** production `CONVEX_SELF_HOSTED_URL`, `CONVEX_SELF_HOSTED_ADMIN_KEY` (secret); preview `NEXT_PUBLIC_CONVEX_URL`.

## 7. Owner actions before Phase 0

1. Sign in at https://convex.trytitan.xyz → **Agent skill** page → create a token.
2. Add to `~/.zshrc`, then open a new terminal (or `source ~/.zshrc`):
   ```sh
   export CONVEX_PORTAL_TOKEN='paste-token-here'
   ```
3. Tell me "token set". I check it with `[ -n "$CONVEX_PORTAL_TOKEN" ]` (never printed) and create `cesto-news-dev`.

## 8. Open decisions

- **Q1** Project names `cesto-news-dev` / `cesto-news`, Vercel project `cesto-news` on the default `*.vercel.app` domain?
- **Q2** Main screen: keep tape's phone feed and add `/desk` for desktop (plan), or make the desktop briefing the home page?
- **Q3** Universe: our basket holdings only, or also keep every xStocks/Backpack stock (wider news, more AI calls)?
- **Q4** Decided: diverge freely, no upstream.

## Tokens on stories (2026-12-11, owner rules)
- Company stories keep the ticker their source gives (Yahoo related tickers, Alpaca symbols, SEC company id). **No AI
  linking for them.** A plain code check drops a card whose article doesn't name the company or ticker (filings exempt).
- Market-wide stories: the AI picks affected tokens from our token list (market funds SPY/QQQ/TLT/USO/GLD/IBIT/ITA plus any
  stock named in the headlines). Each link must quote a headline; code drops links whose quote isn't there
  (`convex/lib/links.ts`). **A story with no verified link is not shown.** `macroData:hideUnlinked` hides older ones.

## Gestures (2026-12-11, `src/components/tape/gestures.ts`)
Direction decided after 10px; sideways only when ≥2× more sideways than vertical. A page turns on a long drag (feed 30%
of the height, side screens 50% of the width) or a flick (≥500 px/s, ≥25px, ≤250ms), one page per gesture. Touches that
start within 20px of the side edges (iOS back swipe) or in the bottom 34px (home indicator) are ignored; a second finger or
a system interruption snaps back. Sources: Android ViewPager, Swiper, use-gesture, Embla, Ionic.
