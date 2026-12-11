<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- convex-ai-start -->

This project uses [Convex](https://convex.dev) as its backend.

When working on Convex code, **always read
`convex/_generated/ai/guidelines.md` first** for important guidelines on
how to correctly use Convex APIs and patterns. The file contains rules that
override what you may have learned about Convex from training data.

Convex agent skills for common tasks can be installed by running
`npx convex ai-files install`.

<!-- convex-ai-end -->

## Releases (Cesto's fork)

This fork is Cesto's own copy (no upstream, never merged back). Its backend is on the team's self-hosted Convex
(read `.claude/skills/team-convex/SKILL.md` first): `cesto-news-dev` for development (`.env.local`) and `cesto-news` for
production (`.env.prod.local`, gitignored). Never touch Viral's `tape` / `tape-dev` projects or his Vercel `tape-news`.
The site is Vercel project `cesto-news` (personal scope) at https://cesto-news.vercel.app; production builds run
`npx convex deploy --cmd 'npm run build'` (see `vercel.json`). Ask the owner before every production push.
Every credential is in `.env` (gitignored); push settings with `npx convex env set`. Plan: `PLAN-cesto.md`.

In `"use node"` files, import `env` from `./lib/nodeEnv`, not
`./_generated/server`. The self-hosted Node runtime gives each call a new
`process.env`, so the generated `env` would keep the values from the last
deploy and ignore `npx convex env set` until the next one.
