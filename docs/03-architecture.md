# 03 · Architecture: static Netlify site + Netlify Functions + Supabase

> Sources: Netlify docs ([Functions overview](https://docs.netlify.com/build/functions/overview/), [Functions API](https://docs.netlify.com/build/functions/api/), [Functions configuration & limits](https://docs.netlify.com/build/functions/configuration/), [Background Functions](https://docs.netlify.com/build/functions/background-functions/), [Environment variables & functions](https://docs.netlify.com/build/functions/environment-variables/), [Netlify Blobs](https://docs.netlify.com/build/data-and-storage/netlify-blobs/), [Rate limiting](https://docs.netlify.com/manage/security/secure-access-to-sites/rate-limiting/)), Supabase docs ([API keys](https://supabase.com/docs/guides/getting-started/api-keys), [Pricing](https://supabase.com/pricing), [Billing](https://supabase.com/docs/guides/platform/billing-on-supabase)). Read December 2026.

## 1. Supabase keys: what goes in the browser and what never does

CleanConnect uses Supabase (Postgres database, Auth, Storage) on the **free plan, which costs nothing**. The browser app uses only the **project URL** and the **publishable key**. The publishable key is safe to ship because **Row Level Security (RLS) is on for every table**, so it can only reach rows a policy allows. The **secret key is never exposed to the browser**; it lives only in Netlify Functions environment variables. This matches the [Supabase API keys docs](https://supabase.com/docs/guides/getting-started/api-keys):

| Key | Format | Where it may live | Why |
|---|---|---|---|
| **Publishable key** | `sb_publishable_...` | Browser / PWA code, safe to commit | Only reaches what **Row Level Security (RLS)** policies allow (Postgres role `anon`, or `authenticated` once a user signs in) |
| **Secret key** | `sb_secret_...` | **Only** in Netlify Functions env vars | Bypasses RLS (`service_role`, `BYPASSRLS`). A leak exposes all data |
| Legacy `anon` / `service_role` | long `eyJ...` JWTs | Same rules as above | **Deprecated in early 2027.** Use the new keys from day one |

So the design is: **project URL + publishable key in the front end, RLS on every table, secret key only in server functions.**

Supabase Free plan limits (from [supabase.com/pricing](https://supabase.com/pricing) and the [billing docs](https://supabase.com/docs/guides/platform/billing-on-supabase)): **500 MB database per project, 50,000 monthly active users, 5 GB egress, 2 active projects, and projects pause after 1 week of inactivity.** The pause is a real risk for a live marketplace. Plan to upgrade to Pro ($25/mo; no pausing, 8 GB disk) before real customers arrive, or keep a scheduled function pinging the DB during the pilot.

## 2. High-level diagram

```
                ┌────────────────────────────── Netlify (CDN + HTTPS) ───────────────────────────────┐
 Phone / PWA ──▶│  Static site (HTML/CSS/JS, manifest, sw.js)   ← built from GitHub main on every push   │
   │            │                                                                                       │
   │  fetch     │  Netlify Functions  (netlify/functions/*.mjs, Node, default region cmh = US-East Ohio)│
   ├───────────▶│   /api/quote         sync      price calculation (shared pricing module)            │
   │            │   /api/checkout      sync      Stripe Checkout session (STRIPE_SECRET_KEY)          │
   │            │   /api/stripe-webhook sync     confirms payment → writes booking (Supabase secret key)│
   │            │   /api/ical-sync     scheduled  pulls host calendars → creates turnover jobs        │
   │            │   /api/notify        sync/bg    SMS/email reminders                                 │
   │            │   /api/console/*     sync+stream+background  Agent Console (see 04-agent-console.md)│
   │            │  Netlify Blobs: job state, audit log, rate-limit counters, agent proposals          │
   │            └───────────────────────────────────────────────────────────────────────────────────────┘
   │  supabase-js (publishable key + user JWT)                         │ secret key (server only)
   └──────────────────────────────────▶  Supabase: Postgres + RLS, Auth, Storage (photos), Realtime ◀┘
                                                     External: Stripe Connect · Twilio/Resend · Claude API · GitHub API
```

**Principle:** the browser talks to Supabase **directly** for ordinary reads and writes that RLS can protect (my profile, my bookings, available pros in my ZIP). It talks to **Netlify Functions** only for anything that needs a secret or must be trusted: prices, payments, webhooks, notifications, admin actions, AI calls and GitHub commits.

## 3. Netlify Functions: the facts that shape the design

From the configuration docs ("Default values" table):

| Setting | Value | Configurable? |
|---|---|---|
| Default region | `cmh` (US East, Ohio) | Yes (`config.region`) |
| Memory | 1024 MB | Yes (`memory` or `vcpu` 0.5–2) |
| **Synchronous execution limit** | **60 seconds** | No |
| **Scheduled execution limit** | **30 seconds** | No |
| **Background execution limit** | **15 minutes** | No |
| Buffered request/response payload | 6 MB (binary is base64-encoded, so ≈ 4.5 MB effective) | No |
| **Streamed response payload** | **20 MB** (streaming functions also have a 60 s limit) | No |
| **Background request/response payload** | **256 KB** | No |

Other facts:
- **Modern syntax**: `export default async (req, context) => new Response(...)` plus `export const config = { path: "/api/x", method: "POST" }`. Files live in `netlify/functions/` and use `.mjs` / `.mts`.
- **Streaming**: return a `Response` whose body is a `ReadableStream`. Good for token-by-token AI chat.
- **Background mode**: `config.background = true` (or the legacy `-background` filename suffix). The client gets **202** immediately. On error, Netlify retries after 1 minute and again 2 minutes later. **Background functions can't stream and their return value is discarded**, so results go somewhere else, such as **Netlify Blobs** or Supabase. Background functions are available on the credit-based Free, Personal and Pro plans.
- **`context.waitUntil(promise)`** keeps work running after the response is sent, but it still counts against the 60 s limit.
- **Environment variables**: read with `process.env.NAME`. **Variables declared in `netlify.toml` are NOT available to functions**; set secrets in the Netlify UI/CLI with the *Functions* scope. **A new deploy is needed** before changed values take effect. Runtime read-only vars: `URL`, `SITE_NAME`, `SITE_ID`.
- **AI Gateway**: on credit-based plans Netlify can auto-set keys for common AI providers. We still plan our own `ANTHROPIC_API_KEY` so spend limits are under our control in the Claude Console. **[verify which applies to our account]**
- **Rate limiting in code** works on all plans through `config.rateLimit = { windowLimit, windowSize, aggregateBy: ["ip","domain"], action: "rate_limit" }`. It **can't** be set in `netlify.toml` for functions.
- **Bundling extra files**: `netlify.toml` → `[functions] included_files = [".claude/agents/*.md"]`. The Agent Console needs this to read agent definitions at runtime.
- **Netlify Blobs**: key/value store per site (`getStore(name)`), with `set`, `get`, `setJSON`, `get(key, { type: "json" })` and conditional writes (`onlyIfMatch` / `onlyIfNew` with ETags). **Eventual consistency by default** (updates reach all edges within 60 s); opt into `consistency: "strong"` per store or per read. Objects up to 5 GB, keys up to 600 bytes. Go functions can't use Blobs. **Use strong consistency for job status and rate-limit counters.**

## 4. Repository layout (proposed)

```
/
├── index.html, book.html, bookings.html, pro/…, host/…, console/index.html
├── assets/ (css, js modules, icons, screens)
├── manifest.webmanifest, sw.js, offline.html
├── src/shared/pricing.js            ← one pricing module used by UI and /api/quote
├── netlify/functions/
│   ├── quote.mjs, checkout.mjs, stripe-webhook.mjs, ical-sync.mjs, notify.mjs
│   └── console-*.mjs                ← Agent Console (agents list, chat, jobs, approve)
├── supabase/migrations/*.sql         ← schema + RLS policies (version-controlled)
├── tests/ (unit, e2e, a11y)
├── .claude/agents/*.md               ← the agent team (read by the console)
├── docs/                             ← this research
└── netlify.toml
```

Recommendation: **plain HTML + ES modules + a small build step (Vite)** keeps the static site simple for the agents to edit and fast on phones. A framework (React/Svelte) is fine later. Whatever we choose, the deploy output stays static files plus functions.

`netlify.toml` sketch:

```toml
[build]
  command = "npm run build"
  publish = "dist"

[functions]
  node_bundler = "esbuild"
  included_files = [".claude/agents/*.md"]

[[headers]]
  for = "/*"
  [headers.values]
    Content-Security-Policy = "default-src 'self'; connect-src 'self' https://*.supabase.co wss://*.supabase.co https://api.stripe.com; img-src 'self' data: https://*.supabase.co; script-src 'self' https://js.stripe.com; frame-src https://js.stripe.com https://checkout.stripe.com"
    X-Content-Type-Options = "nosniff"
    Referrer-Policy = "strict-origin-when-cross-origin"
    Permissions-Policy = "geolocation=(self), camera=(self)"

[[headers]]
  for = "/sw.js"
  [headers.values]
    Cache-Control = "no-cache"
```

## 5. Data model (Supabase Postgres, MVP)

| Table | Key columns | RLS idea |
|---|---|---|
| `profiles` | `id (= auth.uid)`, `role` (customer / host / manager / pro / admin), name, phone, language | user reads/updates own row; admins read all |
| `pros` | `profile_id`, bio, services[], zip_codes[], hourly_rate, verified, insured, rating | public reads verified pros through a `public_pros` view created **`with (security_invoker = true)`** and limited columns (see the rules below) |
| `properties` | owner_id, address (encrypted fields), bedrooms, baths, access_notes (encrypted), ical_url | owner only; assigned pro sees access notes only for a confirmed booking within a time window (security-definer function) |
| `bookings` | customer_id, pro_id, property_id, service, start_at, price_cents, fee_cents, status, stripe_payment_intent | customer and assigned pro read; status changes go **through functions** (server-side state machine) |
| `availability` | pro_id, weekday, start, end / exceptions | pro manages own |
| `reviews` | booking_id, rating, text | author creates once after completion; public read |
| `checklists` / `photos` | booking_id, items, storage paths | booking parties only; Storage bucket policies mirror this |
| `memberships` | profile_id, plan, stripe_subscription_id, status | owner read; writes only from the webhook |

Rules:
- **Enable RLS on every table.** Postgres checks table grants first, then RLS. A missing grant gives a permission error; a policy that matches nothing returns empty rows (Supabase docs).
- **RLS best practices** from the Supabase [Row Level Security guide](https://supabase.com/docs/guides/database/postgres/row-level-security):
  - Always name the role in a policy (`to authenticated` or `to anon`), so policies don't run for roles they weren't meant for.
  - Wrap auth functions in a subselect, `(select auth.uid())`, so Postgres evaluates them once per query instead of once per row.
  - **Index every column used in a policy** (e.g., `bookings.customer_id`, `bookings.pro_id`, `properties.owner_id`).
  - Add explicit filters in client queries too (`.eq('customer_id', userId)`); don't rely on RLS alone to narrow results.
  - **Views bypass RLS by default** (they run as their creator). On Postgres 15+, create views `with (security_invoker = true)` so the caller's RLS applies, or keep them in a schema the API doesn't expose.
  - Security-definer functions also bypass RLS: put them in a non-exposed schema and check `auth.uid()` inside.

```sql
-- example migration: bookings
alter table public.bookings enable row level security;
create index on public.bookings (customer_id);
create index on public.bookings (pro_id);

create policy "customers read own bookings" on public.bookings
  for select to authenticated
  using ((select auth.uid()) = customer_id);

create policy "assigned pro reads booking" on public.bookings
  for select to authenticated
  using ((select auth.uid()) = pro_id);
-- no insert/update policies: status changes go through Netlify Functions (secret key)

-- public directory of verified pros, RLS-respecting
create view public.public_pros with (security_invoker = true) as
  select profile_id, bio, services, zip_codes, rating from public.pros where verified;
create policy "anyone reads verified pros" on public.pros
  for select to anon, authenticated using (verified);
-- With security_invoker, anon can also query public.pros directly, so keep private
-- pro data (phone, address, payout and background-check info) in a separate table
-- (e.g. pro_private) with owner/admin-only policies.
```
- **Prices are never trusted from the client.** `/api/checkout` recomputes the price with `src/shared/pricing.js` and creates the Stripe session.
- **Booking status transitions** (requested → confirmed → in_progress → completed → paid_out / cancelled / disputed) happen only in functions using the secret key, triggered by Stripe webhooks and verified pro actions.
- Use Supabase **Realtime** for live job status ("pro checked in") and **Storage** for checklist photos.
- Keep SQL migrations in `supabase/migrations/` so agents propose schema changes as reviewable files. **Agents never get DB credentials.**

## 6. Auth

- Supabase Auth: email magic link + phone OTP (cleaners often prefer SMS) + Google sign-in.
- The role lives in `profiles.role`. Admin pages check the role server-side (a function verifies the user's JWT with Supabase before acting).
- The **Agent Console is a separate trust zone** with its own gate. See `04-agent-console.md`.

## 7. Environment variables (Netlify UI → Functions scope)

| Name | Used by | Secret? |
|---|---|---|
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | front end (injected at build) and functions | No (public by design) |
| `SUPABASE_SECRET_KEY` | webhook, admin and booking-state functions | **Yes** |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | checkout and webhook | **Yes** |
| `TWILIO_*` / `RESEND_API_KEY` | notify | **Yes** |
| `ANTHROPIC_API_KEY` | console chat/job functions only | **Yes** |
| `GITHUB_TOKEN`, `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_BRANCH` | console approve function only | token **Yes** |
| `CONSOLE_PASSWORD_HASH`, `CONSOLE_SESSION_SECRET` | console auth | **Yes** |

No secret is ever prefixed for client exposure or written into the static build. A CI check should grep `dist/` for `sb_secret_`, `sk_`, `ghp_`, `github_pat_` and `sk-ant-` and fail the build if any appear.

## 8. Deploy flow

1. Connect the GitHub repo in Netlify (Import from Git). The production branch is `main`.
2. Each push to `main` → Netlify build → atomic deploy. Pull requests get **Deploy Previews** with their own URL, which is great for reviewing agent changes.
3. Instant rollback from the Netlify UI if a deploy breaks.
4. The Agent Console's **Approve** writes a commit to GitHub, and the commit triggers this flow (see `04-agent-console.md`).
