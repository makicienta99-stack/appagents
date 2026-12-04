# CleanConnect: research docs

**CleanConnect** is a mobile-first, installable web app (PWA) deployed on Netlify. It's a **South Florida cleaning marketplace** where homeowners, Airbnb/short-term-rental hosts and property managers find and book vetted cleaning professionals. It uses **Supabase** (Postgres, Auth, Storage) and **Netlify Functions**, and includes an **Agent Console** where the owner chats with the project's AI agents and approves their code changes.

These docs are the shared context for the team of expert agents in `.claude/agents/`. Researched December 2026 from official documentation plus market sources (cited in each file).

## Index

| # | File | Covers |
|---|---|---|
| 01 | [01-business-model.md](01-business-model.md) | Segments, services, South Florida price benchmarks (sourced), competitor models (Thumbtack, TaskRabbit, Handy), proposed commission + booking fee + memberships, unit economics with Stripe Connect fees, trust & compliance, KPIs, go-to-market |
| 02 | [02-pwa-installability.md](02-pwa-installability.md) | MDN installability requirements, manifest, iOS vs Android install behavior, service worker caching, web push limits on iOS, **PWA vs Capacitor decision** |
| 03 | [03-architecture.md](03-architecture.md) | Static site + Netlify Functions + Supabase; Netlify limits (60 s sync / 60 s & 20 MB streaming / 15 min background / 256 KB background payload), env vars, Blobs, rate limiting; data model with RLS; deploy flow |
| 04 | [04-agent-console.md](04-agent-console.md) | Agent list from `.claude/agents`, streaming chat via a Netlify Function, propose → review diff → **Approve** → GitHub commit → Netlify redeploy; password gate, fine-grained token, path allow-list, no secrets in the browser, rate limits; long jobs using background functions + Blobs |
| 05 | [05-testing-accessibility.md](05-testing-accessibility.md) | Test pyramid (Vitest, RLS tests, Playwright on Deploy Previews, axe, Lighthouse), WCAG 2.2 AA checklist applied to the app, Definition of Done |

## Key decisions (summary)

1. **Ship as a PWA first** on Netlify. Consider **Capacitor** later, mainly for the cleaner (Pro) app, if we need background location, iOS push without Home Screen install, or App Store presence.
2. **Supabase needs an API key.** The free plan is free, but it isn't keyless. The **publishable key** (`sb_publishable_…`) is safe in the browser *because* Row Level Security protects every table. The **secret key** lives only in Netlify Functions. Avoid the legacy `anon`/`service_role` keys (deprecated in early 2027). The free plan pauses projects after 1 week of inactivity, so budget Supabase Pro ($25/mo) before launch.
3. **Anything that needs a secret or must be trusted runs in a Netlify Function**: prices, payments (Stripe Connect), webhooks, notifications, Claude API calls, GitHub commits.
4. **Revenue:** take rate (~15%) + small up-front customer booking fee + memberships (Plus for homeowners, Host Pro for STR hosts, Manager for property managers). All of these are hypotheses to test.
5. **Agent Console:** agents can only *propose*. A human approves every commit. The GitHub token is fine-grained (this repo, Contents read/write, no Workflows). Agents can never modify `netlify/**`, `netlify.toml`, `.claude/**`, `.github/**` or the console itself. Long agent work runs in **background functions** (15 min) with state in **Netlify Blobs**; chat streams within the 60 s limit.
6. **Default model:** `claude-opus-5-5`, with `claude-sonnet-5-5` / `claude-haiku-5-5` for cheaper agents, chosen per agent via the `model:` frontmatter.
7. **Quality bar:** WCAG 2.2 AA, bilingual EN/ES, tests run in the Netlify build so a failing change doesn't deploy.

## Open questions for the owner

- Worker classification for cleaners (1099 contractors or W-2) → needs a Florida employment attorney.
- Launch area (suggestion: one dense zone such as Fort Lauderdale or Brickell/Downtown Miami).
- Netlify plan (Free credit-based plan or Pro). Pro adds site-wide password options; background functions are available on Free/Personal/Pro credit-based plans.
- Commit approved agent changes straight to `main` (simplest, matches the brief) or to a PR branch with a Deploy Preview first (safer once live)?

## Research notes

- Some official docs hosts (docs.netlify.com, supabase.com) couldn't be fetched directly from the research environment, so their pages were read through a scraping service. The facts quoted come from those official pages.
- Netlify's synchronous function limit is **60 seconds** in the current docs. Older blog posts mention 10 s or 26 s; trust the official table.
- Price figures are from public web pages, many run by cleaning companies themselves. Validate them with real quotes from 5–10 local cleaners before setting prices.
