# CleanConnect: research docs

**CleanConnect** is a mobile-first, installable web app (PWA) deployed on Netlify. It's a **South Florida cleaning marketplace** where homeowners, Airbnb/short-term-rental hosts and property managers find and book vetted cleaning professionals. It uses **Supabase** (Postgres, Auth, Storage) on the free plan and **Netlify Functions**, and includes an **Agent Console** where the owner chats with the project's AI agents and approves their code changes.

These docs are the shared context for the team of expert agents in `.claude/agents/`. Researched December 2026 from official documentation plus market sources (cited in each file).

## Index

| # | File | Covers |
|---|---|---|
| 01 | [01-business-model.md](01-business-model.md) | **Investor-ready plan (Shark Tank pitch)**: market size (TAM/SAM/SOM), services and sourced South Florida pricing, competitors (Turno, Handy/Angi, Thumbtack, TaskRabbit, Homeaglow, franchises), take rate (commission + booking fee), memberships, unit economics per booking, LTV vs CAC by segment, 3-year P&L with sensitivity, $750k-for-15% ask at a $5M valuation, key risks, trust & compliance, go-to-market |
| 02 | [02-pwa-installability.md](02-pwa-installability.md) | MDN installability requirements, manifest, iOS vs Android install behavior, service worker caching, web push limits on iOS, **PWA vs Capacitor decision** |
| 03 | [03-architecture.md](03-architecture.md) | Static site + Netlify Functions + Supabase (publishable key + RLS in the browser, secret key only in functions; RLS best practices); Netlify limits (60 s sync / 60 s & 20 MB streaming / 15 min background / 256 KB background payload), env vars, Blobs, rate limiting; data model with RLS; deploy flow |
| 04 | [04-agent-console.md](04-agent-console.md) | Agent list from `.claude/agents`, streaming chat via a Netlify Function, propose → review diff → **Approve** → GitHub commit → Netlify redeploy; password gate, fine-grained token, path allow-list, no secrets in the browser, rate limits; long jobs using background functions + Blobs |
| 05 | [05-testing-accessibility.md](05-testing-accessibility.md) | Test pyramid (Vitest, RLS tests, Playwright on Deploy Previews, axe, Lighthouse), WCAG 2.2 AA checklist (all new 2.2 criteria) applied to the app, Definition of Done |

## Key decisions (summary)

1. **Ship as a PWA first** on Netlify. Consider **Capacitor** later, mainly for the cleaner (Pro) app, if we need background location, iOS push without Home Screen install, or App Store presence.
2. **Supabase on the free plan ($0).** The browser uses only the project URL and the **publishable key** (`sb_publishable_…`), which is safe because **Row Level Security is on for every table**. The **secret key** is never exposed to the browser; it lives only in Netlify Functions. Use the new keys, not the legacy `anon`/`service_role` keys (deprecated in early 2027). Views use `security_invoker = true` so they don't bypass RLS. The free plan pauses projects after 1 week of inactivity, so budget Supabase Pro ($25/mo) before public launch.
3. **Anything that needs a secret or must be trusted runs in a Netlify Function**: prices, payments (Stripe Connect), webhooks, notifications, Claude API calls, GitHub commits.
4. **Business model:** 15% commission (rising to 17%) + $4 booking fee + memberships (Plus $9.99, Host Pro $29, Manager $99+) ≈ **21% effective take rate**. Contribution is about $15–27 per booking. LTV:CAC is ~3× for recurring homeowners and ~15× for STR hosts, so **lead with STR hosts and property managers**. The 3-year model reaches $20.3M GMV, $4.26M net revenue and **positive EBITDA in year 3** after ~$731k cumulative burn. Sample ask: **$750k for 15% ($5M post-money)**. Run a 90-day pilot before pitching.
5. **Agent Console:** agents can only *propose*. A human approves every commit. The GitHub token is fine-grained (this repo, Contents read/write, no Workflows). Agents can never modify `netlify/**`, `netlify.toml`, `.claude/**`, `.github/**` or the console itself. Long agent work runs in **background functions** (15 min) with state in **Netlify Blobs**; chat streams within the 60 s limit.
6. **Default model:** `claude-opus-5-5`, with `claude-sonnet-5-5` / `claude-haiku-5-5` for cheaper agents, chosen per agent via the `model:` frontmatter.
7. **Quality bar:** WCAG 2.2 AA, bilingual EN/ES, tests run in the Netlify build so a failing change doesn't deploy.

## Open questions for the owner

- Worker classification for cleaners (1099 contractors or W-2) → needs a Florida employment attorney.
- Run the 90-day pilot and replace model assumptions (CAC, repeat rate, average booking) with real data before any investor pitch.
- Launch area (suggestion: one dense zone such as Fort Lauderdale or Brickell/Downtown Miami).
- Netlify plan (Free credit-based plan or Pro). Pro adds site-wide password options; background functions are available on Free/Personal/Pro credit-based plans.
- Commit approved agent changes straight to `main` (simplest, matches the brief) or to a PR branch with a Deploy Preview first (safer once live)?

## Research notes

- Some official docs hosts (docs.netlify.com, supabase.com) couldn't be fetched directly from the research environment, so their pages were read through a scraping service. The facts quoted come from those official pages.
- Netlify's synchronous function limit is **60 seconds** in the current docs. Older blog posts mention 10 s or 26 s; trust the official table.
- The financial model is a planning tool built from sourced benchmarks plus stated assumptions; see the sensitivity table in 01 before quoting numbers.
- Price figures are from public web pages, many run by cleaning companies themselves. Validate them with real quotes from 5–10 local cleaners before setting prices.
