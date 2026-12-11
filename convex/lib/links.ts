// Which of our tokens a story is about, decided by the AI from a short candidate list and checked by code.
// The candidate list keeps the prompt small: only tokens whose ticker or name appears in the text, plus any
// the caller adds (the source's own tag, the market funds). Every link the AI returns must quote the article,
// and the quote must really be in the text; anything else is dropped.

export type TokenRef = { symbol: string; name: string };
export type LinkRole = "main" | "affected" | "market";
export type Link = { symbol: string; role: LinkRole; evidence: string };

// Tickers that are also common words or too short to find safely in running text.
const AMBIGUOUS = new Set(["A", "AI", "ALL", "ARE", "BE", "CAN", "CAT", "DO", "EAT", "FOR", "GO", "HAS", "IT", "NOW", "ON", "ONE", "OPEN", "OUT", "RUN", "SO", "TECH", "TWO", "UP", "WELL", "YOU", "KEY", "LOW", "MAIN", "REAL", "SAFE", "TRUE"]);
const GENERIC_WORD = /^(the|bank|group|global|american|united|first|international|national|general|new|energy|financial|technologies|technology|systems|holdings|capital|digital|health|pharmaceuticals|therapeutics|industries|resources|motors|solutions|software|trust|fund|ishares|spdr|vanguard|invesco)$/i;

const norm = (s: string) => s.toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9.$%' ]+/g, " ").replace(/\s+/g, " ").trim();

/** What to look for in text for a company name: its distinctive first word ("Bloom Energy" → "bloom"), or the
 * whole name when the first word is generic ("Bank of America" → "bank of america"). Null if nothing safe. */
function nameKey(name: string): string | null {
  const words = name.replace(/[^A-Za-z0-9 ]/g, " ").trim().split(/\s+/).filter(Boolean);
  const first = words[0] ?? "";
  if (first.length >= 4 && !GENERIC_WORD.test(first)) return first.toLowerCase();
  if (words.length >= 2) return words.join(" ").toLowerCase();
  return null;
}

/** Up to `max` tokens whose ticker or distinctive name appears in the text. */
export function candidates(text: string, tokens: TokenRef[], always: string[] = [], max = 25): TokenRef[] {
  const plain = ` ${norm(text)} `;
  const raw = ` ${text} `;
  const bySymbol = new Map(tokens.map((t) => [t.symbol, t]));
  const out = new Map<string, TokenRef>();
  for (const s of always) if (bySymbol.has(s)) out.set(s, bySymbol.get(s)!);
  for (const t of tokens) {
    if (out.size >= max) break;
    const sym = t.symbol.replace(/-/g, ".");
    const tickerHit = !AMBIGUOUS.has(sym) && sym.length >= 2 && new RegExp(`[\\s($]${sym.replace(/\./g, "\\.")}[\\s),:;.]`).test(raw);
    const key = nameKey(t.name);
    const nameHit = key !== null && plain.includes(` ${key} `);
    if (tickerHit || nameHit) out.set(t.symbol, t);
  }
  return [...out.values()].slice(0, max);
}

/** Whether the text names this token by ticker or distinctive name (the "small check"). */
export function mentions(text: string, token: TokenRef): boolean {
  return candidates(text, [token], [], 1).length > 0;
}

/** Keeps links whose token is a candidate and whose evidence quote is really in the text. */
export function verify(links: unknown, text: string, allowed: TokenRef[]): Link[] {
  if (!Array.isArray(links)) return [];
  const plain = norm(text);
  const ok = new Set(allowed.map((t) => t.symbol));
  const seen = new Set<string>();
  const out: Link[] = [];
  for (const raw of links as Array<Record<string, unknown>>) {
    const symbol = String(raw?.symbol ?? "").toUpperCase().replace(/\./g, "-");
    const role = raw?.role === "main" || raw?.role === "affected" || raw?.role === "market" ? raw.role : null;
    const evidence = String(raw?.evidence ?? "").trim();
    if (!ok.has(symbol) || !role || seen.has(symbol) || evidence.length < 8) continue;
    // The quote must appear in the article (ignoring case and punctuation); a few words is enough.
    const quote = norm(evidence).split(" ").slice(0, 12).join(" ");
    if (!quote || !plain.includes(quote)) continue;
    seen.add(symbol);
    out.push({ symbol, role, evidence: evidence.slice(0, 200) });
  }
  return out.slice(0, 6);
}
