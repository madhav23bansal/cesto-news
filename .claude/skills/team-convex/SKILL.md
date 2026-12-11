---
name: team-convex
description: Build apps on the team's self-hosted Convex server at convex.trytitan.xyz. Use when an app should use Convex here, or when .env.local has CONVEX_SELF_HOSTED_URL. Covers getting a project (with CONVEX_PORTAL_TOKEN set, the agent creates it), connecting an app, writing Convex functions, auth, files, search, scheduling, deploying to production, and what's different from Convex Cloud. Where Convex's own docs or skills assume Convex Cloud, this skill wins.
---

# Convex on the team's server

The team runs open-source Convex on its own server. Every project made in the portal at https://convex.trytitan.xyz is one Convex deployment with three addresses:

| Address | Used for |
| --- | --- |
| `https://<name>.convex.trytitan.xyz` | Client URL. Apps connect here, and file URLs live here. |
| `https://<name>-site.convex.trytitan.xyz` | HTTP actions (`convex/http.ts`), webhooks and OAuth callbacks |
| `https://<name>-dash.convex.trytitan.xyz` | Dashboard. People open it from the portal. Agents can't sign in to it. |

There are no Convex accounts here. Never run `npx convex login`, never create projects on dashboard.convex.dev, and never use `CONVEX_DEPLOYMENT` or `CONVEX_DEPLOY_KEY`. The CLI finds the project through two variables, normally kept in `.env.local`:

```
CONVEX_SELF_HOSTED_URL='https://<name>.convex.trytitan.xyz'
CONVEX_SELF_HOSTED_ADMIN_KEY='<name>|...'
```

Convex's own docs and skills are written for Convex Cloud. Where they disagree with this file, follow this file.

## Get a project

First check whether this app already has a project: `grep -s CONVEX_SELF_HOSTED_URL .env.local`. If it does, use that one.

Choose names before creating anything:

- A name is 2-32 lowercase letters, digits and hyphens. It starts with a letter, can't have two hyphens in a row, and can't end in `-site` or `-dash`. A few names, such as `api` and `admin`, are reserved.
- Use one project per app and environment: for example `my-app-dev` for development and `my-app` for production. Never point local development at production, because `npx convex dev` pushes code on every save.
- The name decides what browsers see. A name ending in `-dev` makes a development project: browsers get its function logs and error details, which helps debugging. Every other project is treated as production: browsers get no logs and only a generic `Server Error` with a request ID, as on Convex Cloud, and so does `npx convex run`. `npx convex logs` still shows everything. `ConvexError` data still reaches the client either way.
- If several people develop the app at once, give each person a dev project of their own, such as `my-app-alex-dev`. Each push replaces every function in the project.
- Never share a project between two apps. Pushing a different `convex/` folder replaces every function and unmounts the other app's components.
- Reuse projects rather than making throwaway ones. Each project takes three HTTPS certificates, and Let's Encrypt issues at most 50 a week for the whole domain.

### With an agent token

If `CONVEX_PORTAL_TOKEN` is set (check with `[ -n "$CONVEX_PORTAL_TOKEN" ] && echo set`, and never print it), create the project yourself. This writes its two lines into `.env.local` and prints only the name and client URL, so the admin key stays out of the chat:

```sh
curl -sS https://convex.trytitan.xyz/api/projects \
  -H "Authorization: Bearer $CONVEX_PORTAL_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name": "my-app-dev"}' |
node -e '
let body = "";
process.stdin.on("data", (chunk) => (body += chunk)).on("end", () => {
  const r = body ? JSON.parse(body) : { error: "No answer from the portal" };
  if (r.error) { console.error(r.error); process.exit(1); }
  require("fs").appendFileSync(".env.local", r.envLocal);
  console.log(`Created ${r.name}: ${r.url}`);
});'
```

Creating a project takes up to a minute. The JSON answer also has `siteUrl`, `dashboardUrl` and `adminKey`; the key is only ever sent this once.

To see every project, with its owner, state and URLs but no keys:

```sh
curl -sS https://convex.trytitan.xyz/api/projects -H "Authorization: Bearer $CONVEX_PORTAL_TOKEN"
```

A token can create up to 5 projects a day. It can't delete projects or get the key of a project it didn't just create, so ask the user for those. A `401` means the token stopped working, so ask the user for a new one. A `403` means the user's portal password expired: ask them to sign in at https://convex.trytitan.xyz and choose a new one, and the token works again.

### Without a token

Ask the user to:

1. Sign in at https://convex.trytitan.xyz.
2. Under **New project**, enter the name and click **Create**.
3. Open the project in the list, click **Copy** on its `.env.local` box, and paste the two lines into `.env.local` at the root of the app.

Ask them to paste the lines into the file themselves, so the admin key stays out of the chat. If they paste them to you, write them to `.env.local` and don't repeat the key back. To let you create projects next time, they can make a token on the portal's **Agent skill** page and add the `export CONVEX_PORTAL_TOKEN=...` line it shows to their shell profile.

A project's owner or an admin can delete it in the portal.

## Keep the admin key secret

The admin key gives full control of the project: every table, function and environment variable. It can't be revoked.

- Keep it in `.env.local`, and make sure `.gitignore` covers that file. In a hosting provider, store it as a secret environment variable.
- Never commit it, log it or print it. Never put it in a variable the browser can read, such as `VITE_*`, `NEXT_PUBLIC_*` or `EXPO_PUBLIC_*`.
- Apps don't need it. Browsers and phones only need the client URL.
- If it leaks, tell the user right away.

## Connect an app

In an existing app, put the two lines in `.env.local`, then run:

```
npm install convex
npx convex dev --once
```

`--once` pushes the `convex/` folder, prints any errors and exits. Plain `npx convex dev` keeps watching and pushes on every save. Run that in the background, or let the user run it in their own terminal.

The first run does three things:

- It creates `convex/`, with typed code in `convex/_generated/`.
- It adds the client URL to `.env.local` under the name the framework reads, plus the HTTP actions URL: `VITE_CONVEX_URL` and `VITE_CONVEX_SITE_URL` for Vite, or `NEXT_PUBLIC_CONVEX_URL` and `NEXT_PUBLIC_CONVEX_SITE_URL` for Next.js.
- It writes `AGENTS.md` and `CLAUDE.md`, which point to the docs for the installed version.

If the CLI asks you to log in, choose a team or create a project, stop. Either `.env.local` is missing the two lines, or it still has a `CONVEX_DEPLOYMENT` line, which you should delete.

To start a new app from a template (this runs without prompts):

```
npm create convex@latest my-app -- --template react-vite   # or --template nextjs
cd my-app
# put the two lines in .env.local
npx convex dev --once
npm run dev   # runs convex dev and the frontend together
```

Ignore what a template's `.env.example` and README say about `CONVEX_DEPLOY_KEY` and dashboard.convex.dev. Templates also install Convex's own agent skills under `.agents/skills/` and `.claude/skills/`. They're good for writing code, but this file wins wherever it differs from them.

Client code only needs the client URL. `node_modules/convex/docs/quickstart/` has a setup page for each framework.

## Write Convex code

Before you write Convex code, read `node_modules/convex/docs/what-to-use-when.md`, then the pages it points to. `node_modules/convex/docs/index.md` lists every page. These docs match the installed version, so trust them over what you remember.

The working loop:

- After changing anything in `convex/`, run `npx convex dev --once` to type-check and push, then fix whatever it reports.
- Call a function: `npx convex run messages:send '{"body": "hi"}'`.
- List tables with `npx convex data`. Show rows with `npx convex data messages --limit 20`.
- Watch logs with `npx convex logs`. It streams until it's stopped, so run it in the background or with a time limit.
- Set environment variables with `npx convex env set NAME value`; `env list`, `env get NAME` and `env remove NAME` also work. Functions read them as `process.env.NAME`. When the CLI detects an agent, `env list` shows names only, so add `--include-values` if you need the values.
- Convex's MCP server works here: `npx convex mcp start`. All of its tools work except `insights`. It treats every project here as development, so its write tools are on even for production projects. For a production project, start it with `--disable-tools run,envSet,envRemove`.
- Ask the user before anything that destroys data, such as `npx convex import --replace` or `--replace-all`, clearing a table or deleting a project.

## What Convex gives you here

| Feature | How | Here |
| --- | --- | --- |
| Database with realtime queries | `convex/schema.ts`, `query`, `mutation`. React's `useQuery` re-renders when data changes. | Works |
| Indexes and pagination | `.index()`, `.withIndex()`, `.paginate()`, `usePaginatedQuery` | Works |
| Full-text search | `.searchIndex()`, `.withSearchIndex()` | Works |
| Vector search | `.vectorIndex()`, plus `ctx.vectorSearch()` in an action | Works |
| File storage | `ctx.storage.generateUploadUrl()` returns a URL the client POSTs the file to. Save the `storageId` it returns. Get a link with `ctx.storage.getUrl()`. | Works. File URLs are `https://<name>.convex.trytitan.xyz/api/storage/...` |
| Scheduled functions | `ctx.scheduler.runAfter()`, `ctx.scheduler.runAt()` | Works |
| Cron jobs | `convex/crons.ts` | Works |
| HTTP endpoints and webhooks | `convex/http.ts` with `httpRouter` | Works, at `https://<name>-site.convex.trytitan.xyz/<path>` |
| Actions, npm packages, outside APIs | `action`. Put `"use node"` at the top of a file to run it in Node.js. | Works. Node.js 24, with outbound internet. |
| Environment variables | `npx convex env set`, `process.env` | Works. `CONVEX_CLOUD_URL` and `CONVEX_SITE_URL` are set for you. |
| Components | `convex/convex.config.ts`, `app.use(...)` | Work, except those that use the AI Gateway, such as `@convex-dev/ai-budget` |
| Auth | See the Auth section below | Convex Auth, or any OpenID Connect or JWT provider |
| Export and import | `npx convex export --path backup.zip --include-file-storage`, `npx convex import` | Works |
| Logs | `npx convex logs`, or the dashboard's Logs page | Works. Only recent logs are kept. Browsers see them only for `-dev` projects. |
| Log streams and error reporting | Dashboard, Settings, Integrations: Axiom, Datadog, PostHog, webhooks, Sentry | Available with no paid plan |
| Dashboard | Data, functions, files, schedules, logs, environment variables, history | People open it from the portal. `npx convex dashboard` doesn't work here. |
| Tests | `convex-test` with Vitest runs functions locally | Works, without the server |

## Auth

**Convex Auth** keeps accounts inside the app. Use version 2, which runs as Convex components. It needs no signing keys or secrets, because the project signs its own tokens. Username and password sign-in has been tested on this server. Follow the bundled docs in `node_modules/convex/docs/auth/convex-auth/`, starting with `getting-started.mdx`. Ignore older guides that run `npx @convex-dev/auth` or set `JWT_PRIVATE_KEY` and `JWKS`: those are for version 1.

For OAuth sign-in (Google, GitHub, Apple and others), the callback is on the project's `-site` host. Wherever the docs show a `...convex.site/...` address, register `https://<name>-site.convex.trytitan.xyz/...` instead, such as `https://<name>-site.convex.trytitan.xyz/oauth/github/callback`. Then set `SITE_URL` to the app's own origin: `npx convex env set SITE_URL https://my-app.example`.

**Another provider** (Clerk, Auth0, WorkOS, or any OpenID Connect issuer): set it up in `convex/auth.config.ts` as its page in `node_modules/convex/docs/auth/` describes. The server fetches the provider's keys over the internet.

## Deploy to production

Production is its own project, such as `my-app`, with its own two lines. Keep those lines out of `.env.local`. Ask the user before every push to production, and before changing production data or environment variables.

**From a hosting provider** such as Vercel or Netlify:

1. In the provider's production environment, set `CONVEX_SELF_HOSTED_URL` and `CONVEX_SELF_HOSTED_ADMIN_KEY` to the production project's values. Mark the key as secret.
2. Set the build command to `npx convex deploy --cmd 'npm run build'`. It pushes the functions, then runs the build with the client URL set, as `VITE_CONVEX_URL`, `NEXT_PUBLIC_CONVEX_URL` or whichever name the framework uses. If the app reads a different name, add `--cmd-url-env-var-name NAME`.
3. There are no preview deployments here, so don't run `convex deploy` for preview builds. On Vercel, for example, use this build command: `if [ "$VERCEL_ENV" = production ]; then npx convex deploy --cmd 'npm run build'; else npm run build; fi`. Then set the Preview environment's client URL variable to a dev project's client URL. Previews then use whatever functions that dev project has.

**From your machine:** keep the production lines in a file such as `.env.prod.local`, and make sure git ignores it. Variables set in the shell take priority over `.env.local`, so this runs any command against production:

```
(set -a; . ./.env.prod.local; set +a; npx convex deploy)
(set -a; . ./.env.prod.local; set +a; npx convex env set RESEND_API_KEY ...)
```

If a push fails because existing documents don't match the new schema, fix the data first: make the new fields optional, or migrate the data with `@convex-dev/migrations`. Never delete data to get past the error.

## Not available here (Convex Cloud only)

- **Accounts, teams and roles.** There's no `npx convex login`, dashboard.convex.dev, team roles, SSO or audit log. The portal handles sign-in, and everyone on it can see every project's admin key.
- **Deploy keys and preview deployments.** There's no `CONVEX_DEPLOY_KEY`, no read-only or scoped keys, no `--preview-create`, and no separate dev and prod inside one project. Use separate projects and their admin keys.
- **AI Gateway.** Calls fail with `AiGatewayUnavailable`. Call the model provider's API from an action instead, with its key set by `npx convex env set`.
- **Backups.** There are no dashboard backups or restores. The server's disk is snapshotted daily and each snapshot is kept for 7 days, but only an admin can restore one. For your own copy, run `npx convex export --path backup.zip --include-file-storage`. The export doesn't include environment variables, so save those separately.
- **Insights and usage.** There's no Insights page, no `npx convex insights`, and no usage or billing pages.
- **Node.js settings.** `node.nodeVersion` and `node.defaultMemoryMb` in `convex.json` don't work, so remove them. Node actions use Node.js 24.
- **Custom domains.** Ask an admin.
- **Scale and guarantees.** It's one server, with no automatic scaling, no failover, no SLA, and no SOC 2 or HIPAA.

## Limits on this server

- Every project runs on one server in AWS Mumbai (ap-south-1), with 4 vCPUs, 15 GB of memory and about 190 GB of disk.
- A project's backend can use up to 3 GB of memory.
- The portal won't create a project when less than 2 GB of memory is free, or when there are already 60 projects.
- Per-function limits (run time, document size, reads and writes) and concurrency match Convex Cloud's free plan. See `node_modules/convex/docs/production/state/limits.mdx`.

## Troubleshooting

- **`BadAdminKey` or 401:** the key is wrong or belongs to another project. Copy the two lines again from the portal.
- **Only `Server Error` and a request ID, in the browser or from `npx convex run`:** the project isn't a `-dev` project, so error details stay on the server. Run `npx convex logs --history 20` (with a time limit, since it keeps streaming) to see the logs and stack trace. To show a message to users, throw a `ConvexError`.
- **The CLI asks you to log in or choose a team:** see "Connect an app" above.
- **`AiGatewayUnavailable`:** see "AI Gateway" above.
- **The project shows as unhealthy in the portal, or its URLs stop answering:** tell the user. The project's owner or an admin can check the server.
- **TLS errors right after a project was created:** its certificates are still being issued. Wait a minute and try again.

This skill was tested with the `convex` npm package 1.51 in December 2026. The latest version is on the portal's **Agent skill** page.
