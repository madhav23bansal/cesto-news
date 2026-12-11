import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.interval("token prices (Jupiter)", { minutes: 1 }, internal.jobs.run, { job: "tokens" });
crons.interval("stock quotes (Yahoo)", { minutes: 2 }, internal.jobs.run, { job: "quotes" });
crons.interval("daily closes (Yahoo)", { minutes: 5 }, internal.jobs.run, { job: "closes" });
crons.interval("news (Alpaca, Yahoo, EDGAR)", { seconds: 30 }, internal.jobs.run, { job: "news" });
crons.interval("market-wide news (Fed, policy, war, oil, crypto)", { minutes: 10 }, internal.jobs.run, { job: "macro" });
crons.interval("token universe (Cesto tokens)", { hours: 24 }, internal.jobs.run, { job: "universe" });
crons.interval("urgent Web Push", { minutes: 1 }, internal.jobs.run, { job: "alerts" });

export default crons;
