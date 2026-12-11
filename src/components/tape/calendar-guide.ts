// Plain-language notes for common US economic releases: what each measures, and what a number above or below
// the economists' forecast usually does to markets. These are typical reactions, not predictions.

export type Guide = {
  what: string;
  why: string;
  higher: string; // when the number comes in above the forecast
  lower: string; // when it comes in below
  words: string[]; // to find related news
};

const INFLATION_UP = "Inflation running hotter makes interest-rate cuts less likely: bond yields and the dollar tend to rise; stocks, especially tech, and crypto tend to fall.";
const INFLATION_DOWN = "Cooler inflation makes rate cuts more likely: yields and the dollar tend to fall; stocks and crypto tend to rise.";
const JOBS_UP = "A stronger job market means the economy is holding up, but it can also keep rates higher for longer: yields and the dollar tend to rise; the stock reaction is mixed.";
const JOBS_DOWN = "A weaker job market raises the odds of rate cuts: yields and the dollar tend to fall; stocks can rise on cheaper money or fall on slowdown fears.";
const GROWTH_UP = "A stronger economy supports company profits: stocks tend to rise, though yields can climb too.";
const GROWTH_DOWN = "A weaker economy raises slowdown worries but also the odds of rate cuts: yields tend to fall; stocks often fall.";

const GUIDES: Array<[RegExp, Guide]> = [
  [/core cpi/i, { what: "Core CPI: how fast consumer prices are rising, leaving out food and energy, which swing a lot. The Fed watches it closely.", why: "It is the clearest read on underlying inflation, which decides how soon the Fed can cut interest rates.", higher: INFLATION_UP, lower: INFLATION_DOWN, words: ["inflation", "cpi", "consumer price"] }],
  [/\bcpi\b/i, { what: "CPI (Consumer Price Index): how fast the prices people pay are rising.", why: "The headline inflation number. It moves expectations for interest rates.", higher: INFLATION_UP, lower: INFLATION_DOWN, words: ["inflation", "cpi", "consumer price"] }],
  [/\bppi\b/i, { what: "PPI (Producer Price Index): how fast prices that businesses charge each other are rising.", why: "An early signal for consumer inflation a few months later.", higher: INFLATION_UP, lower: INFLATION_DOWN, words: ["inflation", "ppi", "producer price"] }],
  [/core pce|pce price/i, { what: "PCE prices: the Fed's preferred measure of inflation.", why: "The Fed sets its 2% target on this number, so it feeds straight into rate decisions.", higher: INFLATION_UP, lower: INFLATION_DOWN, words: ["inflation", "pce"] }],
  [/non-?farm|nfp|employment change/i, { what: "Non-farm payrolls: how many jobs the US economy added last month (the monthly jobs report).", why: "The most-watched sign of economic strength and of where interest rates go next.", higher: JOBS_UP, lower: JOBS_DOWN, words: ["jobs", "payroll", "employment", "hiring"] }],
  [/unemployment rate/i, { what: "Unemployment rate: the share of people looking for work who can't find it.", why: "Rising unemployment is a classic recession signal and pushes the Fed toward cuts.", higher: JOBS_DOWN, lower: JOBS_UP, words: ["unemployment", "jobs", "labor"] }],
  [/unemployment claims|jobless claims/i, { what: "Weekly jobless claims: how many people newly applied for unemployment benefits last week.", why: "The fastest, weekly read on layoffs.", higher: JOBS_DOWN, lower: JOBS_UP, words: ["jobless", "claims", "layoffs"] }],
  [/average hourly earnings/i, { what: "Average hourly earnings: how fast wages are growing.", why: "Fast wage growth can keep inflation high.", higher: INFLATION_UP, lower: INFLATION_DOWN, words: ["wages", "earnings", "jobs"] }],
  [/jolts|job openings/i, { what: "JOLTS: how many jobs are open and waiting to be filled.", why: "Shows how tight the job market is.", higher: JOBS_UP, lower: JOBS_DOWN, words: ["job openings", "jolts", "labor"] }],
  [/federal funds rate|interest rate decision/i, { what: "The Fed's interest-rate decision: the rate banks charge each other overnight, which sets the cost of borrowing across the economy.", why: "The single biggest driver of stocks, bonds, the dollar and crypto. Markets react to the decision and even more to hints about the next move.", higher: "A hike, or fewer cuts than expected: yields and the dollar rise; stocks and crypto usually fall.", lower: "A cut, or more cuts than expected: yields and the dollar fall; stocks and crypto usually rise.", words: ["fed", "federal reserve", "interest rate", "powell", "fomc"] }],
  [/fomc statement|fomc economic projections|fomc press conference|fomc meeting minutes/i, { what: "The Fed's statement, forecasts, press conference or minutes: how Fed officials see inflation, jobs and the path of interest rates.", why: "Markets move on the tone: 'hawkish' (worried about inflation, rates stay high) or 'dovish' (ready to cut).", higher: "A hawkish tone (more worried about inflation): yields and the dollar rise; stocks and crypto tend to fall.", lower: "A dovish tone (ready to cut): yields and the dollar fall; stocks and crypto tend to rise.", words: ["fed", "fomc", "powell", "federal reserve", "rate"] }],
  [/fomc member|fed chair|powell|fed governor/i, { what: "A speech by a Fed official.", why: "Hints about future interest-rate moves can shift markets, especially from the Fed Chair.", higher: "Hawkish remarks (rates high for longer): yields and the dollar rise; stocks and crypto can dip.", lower: "Dovish remarks (cuts sooner): yields fall; stocks and crypto can rise.", words: ["fed", "powell", "federal reserve", "rate"] }],
  [/treasury sec|bessent/i, { what: "A speech by the US Treasury Secretary.", why: "Can move markets on tariffs, the dollar, government borrowing or policy hints.", higher: "Comments that sound tougher on trade or borrowing can lift yields and weigh on stocks.", lower: "Calming comments can support stocks.", words: ["treasury", "bessent", "tariff"] }],
  [/\bgdp\b/i, { what: "GDP: how fast the whole US economy grew.", why: "The broadest measure of economic health.", higher: GROWTH_UP, lower: GROWTH_DOWN, words: ["gdp", "economy", "growth"] }],
  [/retail sales/i, { what: "Retail sales: how much people spent in shops and online last month.", why: "Consumer spending is about two-thirds of the US economy.", higher: GROWTH_UP, lower: GROWTH_DOWN, words: ["retail sales", "consumer", "spending"] }],
  [/ism .*pmi|pmi/i, { what: "PMI: a survey of purchasing managers on whether business is growing (above 50) or shrinking (below 50).", why: "An early sign of where the economy is heading.", higher: GROWTH_UP, lower: GROWTH_DOWN, words: ["pmi", "manufacturing", "services", "ism"] }],
  [/consumer confidence|consumer sentiment|uom/i, { what: "Consumer confidence: how upbeat people feel about the economy and their finances.", why: "Confident people spend more, which supports growth.", higher: GROWTH_UP, lower: GROWTH_DOWN, words: ["consumer", "sentiment", "confidence"] }],
  [/crude oil inventories|oil inventories/i, { what: "Crude oil inventories: how much oil is stored in the US, reported weekly.", why: "A direct read on oil supply and demand.", higher: "More oil in storage than expected: oil prices tend to fall (good for airlines, bad for energy stocks).", lower: "Less oil than expected: oil prices tend to rise (good for energy stocks).", words: ["oil", "crude", "inventories"] }],
  [/durable goods/i, { what: "Durable goods orders: orders for long-lasting products like machines and aircraft.", why: "Shows whether businesses are investing.", higher: GROWTH_UP, lower: GROWTH_DOWN, words: ["durable goods", "orders"] }],
  [/building permits|housing starts|home sales/i, { what: "Housing data: how many homes are being built or sold.", why: "Housing is very sensitive to interest rates and an early economic signal.", higher: GROWTH_UP, lower: GROWTH_DOWN, words: ["housing", "home", "mortgage"] }],
];

const GENERIC: Guide = {
  what: "An economic release or official event on this week's calendar.",
  why: "Impact shows how much it has moved markets in the past: high impact releases can move stocks, rates and the dollar within minutes.",
  higher: "A number well above the forecast usually counts as a surprise and moves the related market.",
  lower: "A number well below the forecast usually counts as a surprise in the other direction.",
  words: [],
};

export function guideFor(title: string): Guide {
  return GUIDES.find(([re]) => re.test(title))?.[1] ?? { ...GENERIC, words: title.toLowerCase().split(/\s+/).filter((w) => w.length > 3) };
}
