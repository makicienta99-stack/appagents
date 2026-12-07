# CleanConnect

A mobile-friendly, installable web app (PWA) for booking reliable cleaners in South Florida (Miami-Dade, Broward, Palm Beach), in English and Spanish. It's hosted on **Netlify** and uses **Supabase** (free plan) for data. It also includes an **Agent Console** where the owner chats with the project's AI agents and approves their code changes.

- Research and plans: [`docs/`](docs/README.md)
- AI agent team: [`.claude/agents/`](.claude/agents/)

## What's in the app (version 0.1)

| Part | What it does |
|---|---|
| Home page (`public/index.html`) | Instant all-in price quote, booking request form, sections for Airbnb hosts, property managers and cleaners, FAQ, English/Spanish toggle |
| Installable | Web app manifest, icons, offline page and service worker. Installs from Chrome on Android, and from Share → Add to Home Screen on iPhone |
| Supabase | `booking_requests` and `pro_applications` tables. Row Level Security is on: visitors can **send** a request but can never read anyone's data |
| Agent Console (`/console/`) | Password-protected. Lists the agents (name, model, personality), streams chat, shows proposed changes as a diff, and commits to GitHub only when you click **Approve** |
| Tests (`npm test`) | Pricing, form validation, translations, console security (allow-list, sessions, signed proposals), "no secrets in the browser" and "RLS on every table". Netlify runs them before every deploy |

Payments, customer accounts and cleaner dashboards come next (see `docs/`).

## How to put it online (about 20 minutes)

### 1. Supabase (free plan)
1. Go to [supabase.com](https://supabase.com), create a free account and a **New project** (pick a US East region).
2. Open **SQL Editor** → **New query**, paste everything from `supabase/migrations/0001_booking_requests_and_pro_applications.sql`, and click **Run**.
3. Open **Project Settings → API Keys** and copy:
   - the **Project URL** (`https://xxxx.supabase.co`)
   - the **Publishable key** (starts with `sb_publishable_`)
   
   Do **not** copy the secret key. The app doesn't need it.

### 2. Netlify
1. Go to [netlify.com](https://www.netlify.com), sign in with GitHub, then **Add new project → Import an existing project → GitHub** and pick `appagents`, branch `main`. Netlify reads the build settings from `netlify.toml`.
2. In **Site configuration → Environment variables** (called **Project configuration** in newer Netlify menus), add:

| Variable | Value | Scope |
|---|---|---|
| `SUPABASE_URL` | Project URL from step 1 | Builds |
| `SUPABASE_PUBLISHABLE_KEY` | Publishable key from step 1 | Builds |
| `CONSOLE_PASSWORD` | A long password you choose for the Agent Console | Functions |
| `CONSOLE_SESSION_SECRET` | Any random text of 32+ characters | Functions |
| `ANTHROPIC_API_KEY` | From [platform.claude.com](https://platform.claude.com) → API keys | Functions |
| `GITHUB_TOKEN` | Fine-grained token (step 3) | Functions |
| `GITHUB_OWNER` | `makicienta99-stack` | Functions |
| `GITHUB_REPO` | `appagents` | Functions |
| `GITHUB_BRANCH` | `main` | Functions |

   Give the secret values the **Functions** scope only, not Builds. The build runs code that agents are allowed to change (tests), so secrets shouldn't be visible there.
3. **Deploys → Trigger deploy**. Your site will be at `https://<name>.netlify.app`. Without the Supabase variables the site still works in **demo mode**: requests aren't saved, and the page says so.

### 3. GitHub token for the Agent Console
GitHub → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**:
- **Repository access:** Only select repositories → `appagents`
- **Permissions:** Contents → **Read and write** (nothing else; no Workflows)
- **Expiration:** 90 days (set a reminder to renew it)

### 4. Use it
- **See booking requests and cleaner applications:** Supabase → **Table Editor**.
- **Agent Console:** open `https://<your-site>/console/`, log in, pick an agent and describe the change you want. Review the diff, then click **Approve and deploy**. Netlify redeploys in a minute or two, and only if the tests pass.

## Security rules (built in)
- The browser gets only the Supabase URL and the **publishable** key. RLS protects every table, and the build refuses a key that isn't `sb_publishable_…`.
- The Claude API key, the GitHub token and the console password live only in Netlify Functions environment variables.
- Agents can only *propose*. Approval re-checks a server signature (proposals can't be tampered with in the browser), the path allow-list (only `public/`, `docs/`, `supabase/migrations/`, `tests/`, `README.md`; never `netlify/`, `.claude/`, `package.json`, the console or the service worker) and that the files haven't changed since the agent read them.
- Rate limits: login 5/min, chat 20/min, approve 10/min per IP.
- Supabase migrations are **not** applied automatically. After approving a new migration, run it yourself in the SQL Editor.

## Local development
```bash
npm install
```
```bash
npm test
```
```bash
npx netlify-cli dev
```
