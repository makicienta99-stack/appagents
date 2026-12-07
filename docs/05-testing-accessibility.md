# 05 · Testing and accessibility

> Standards and tools: [WCAG 2.2](https://www.w3.org/TR/WCAG22/) (target **Level AA**), [WAI-ARIA Authoring Practices](https://www.w3.org/WAI/ARIA/apg/), [MDN Accessibility](https://developer.mozilla.org/en-US/docs/Web/Accessibility), [axe-core](https://github.com/dequelabs/axe-core), [Playwright](https://playwright.dev/), [Lighthouse](https://developer.chrome.com/docs/lighthouse/overview), [Vitest](https://vitest.dev/), [Netlify CLI `netlify dev`](https://docs.netlify.com/api-and-cli-guides/cli-guides/get-started-with-cli/).

## 1. Test pyramid for CleanConnect

| Layer | Tool | What we test | When |
|---|---|---|---|
| **Unit** | Vitest | `src/shared/pricing.js` (every service × size × add-on × discount × surcharge), date/slot logic, the console's `isWritable` allow-list, cookie HMAC sign/verify, model-ID mapping, frontmatter parser | every commit |
| **Function tests** | Vitest, calling handlers with `new Request(...)` | Status codes, auth required on every `/api/console/*`, rate-limit config present, Stripe webhook signature check, price recomputed server-side | every commit |
| **Database/RLS tests** | Supabase CLI local stack + SQL tests (pgTAP) or JS tests with two test users | Customer A **can't** read customer B's bookings; a pro sees access notes only for their confirmed booking; anonymous users see only verified pros | every migration |
| **End-to-end** | Playwright (mobile viewports: iPhone 15 and Pixel 8 emulation) against `netlify dev` locally and against each **Deploy Preview** URL | Book a cleaning (Stripe test mode), host turnover from iCal, pro accepts and completes a job, console login → chat → job → approve (GitHub calls mocked) | every PR / Deploy Preview |
| **Accessibility automated** | `@axe-core/playwright` in every E2E page visit; Lighthouse CI | Zero serious/critical axe violations; Lighthouse accessibility ≥ 95 | every PR |
| **PWA checks** | Lighthouse CI + Playwright | Manifest valid, SW registered, offline page works (`context.setOffline(true)`), installability | every PR |
| **Performance** | Lighthouse CI (mobile, throttled) | LCP < 2.5 s, CLS < 0.1, INP < 200 ms, JS bundle budget (e.g., < 150 KB gzip on the booking page) | every PR |
| **Manual** | Real iPhone (Safari + VoiceOver), real Android (Chrome + TalkBack), keyboard only, 200% zoom | Install flow, screen-reader booking, camera upload, push permission | before each release |
| **Security** | Secret-scan of `dist/` (grep), `npm audit`, header check (CSP present), console auth tests | No secrets shipped; no console endpoint without a session | every PR |

**Agent-change rule:** a proposal from the Agent Console should include or update tests for what it changes. The PR variant (section 6.6 of `04-agent-console.md`) lets CI run before merge. In the direct-to-`main` variant, Netlify's build command should run `npm test`, so a failing test **fails the deploy** and the previous version stays live: `command = "npm test && npm run build"`.

## 2. Example tests

```js
// tests/unit/pricing.test.js
import { describe, it, expect } from "vitest";
import { quote } from "../../src/shared/pricing.js";
describe("pricing", () => {
  it("2-bed standard biweekly gets 10% off", () => {
    expect(quote({ service: "standard", bedrooms: 2, baths: 2, frequency: "biweekly" }).cleaningCents).toBe(13050);
  });
  it("same-day STR turnover adds a surcharge", () => {
    const base = quote({ service: "str_turnover", bedrooms: 1, baths: 1 });
    const rush = quote({ service: "str_turnover", bedrooms: 1, baths: 1, sameDay: true });
    expect(rush.totalCents).toBeGreaterThan(base.totalCents);
  });
});
```

```js
// tests/unit/allowlist.test.js
import { isWritable } from "../../netlify/functions/_lib/console.mjs";
it.each([
  ["src/book.js", true], ["docs/x.md", true], ["netlify/functions/console-chat.mjs", false],
  ["../etc/passwd", false], ["src/../netlify.toml", false], [".claude/agents/qa.md", false],
  [".github/workflows/ci.yml", false], ["/src/a.js", false], ["src//a.js", false],
])("%s → %s", (p, ok) => expect(isWritable(p)).toBe(ok));
```

```js
// tests/e2e/booking.spec.js
import { test, expect, devices } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
test.use({ ...devices["iPhone 15"] });
test("customer books a standard clean", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("ZIP code").fill("33301");
  await page.getByRole("button", { name: "Get price" }).click();
  await expect(page.getByText("$145")).toBeVisible();
  const a11y = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
  expect(a11y.violations.filter(v => ["serious", "critical"].includes(v.impact))).toEqual([]);
});
```

Run E2E with `--trace off` by default (turn traces on only to debug a failure), and point it at the Deploy Preview URL in CI with `BASE_URL`.

## 3. Accessibility requirements (WCAG 2.2 AA), applied to CleanConnect

WCAG 2.2 (a W3C Recommendation) adds **9 success criteria** to WCAG 2.1 and **removes 4.1.1 Parsing** ([What's New in WCAG 2.2](https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/)). Level AA conformance means meeting every A and AA criterion. The new ones:

| SC | Name | Level | CleanConnect impact |
|---|---|---|---|
| 2.4.11 | Focus Not Obscured (Minimum) | AA | Sticky header / bottom nav / cookie banner never fully hide the focused element |
| 2.4.12 | Focus Not Obscured (Enhanced) | AAA | Nice to have |
| 2.4.13 | Focus Appearance | AAA | Nice to have; we still use a thick, high-contrast focus ring |
| 2.5.7 | Dragging Movements | AA | Map pin, checklist reorder and calendar drag all have tap/button alternatives |
| 2.5.8 | Target Size (Minimum) | AA | Targets at least 24×24 CSS px (aim 44×44) |
| 3.2.6 | Consistent Help | A | Help / WhatsApp / Call in the same place on every page |
| 3.3.7 | Redundant Entry | A | Reuse saved address and property details; don't ask twice |
| 3.3.8 | Accessible Authentication (Minimum) | AA | Magic link / OTP, paste allowed, password managers work, no puzzles |
| 3.3.9 | Accessible Authentication (Enhanced) | AAA | Nice to have |

Automated tools (axe) catch only part of these; 2.4.11, 2.5.7, 3.2.6 and 3.3.7 need manual checks in the release checklist.

**Perceivable**
- Text contrast **≥ 4.5:1** (≥ 3:1 for large text and for UI components and focus indicators). Check the teal brand color against white. `#0e7c86` on white is about 4.9:1; test every pair with a contrast checker.
- Every image has an `alt`. Before/after photos get meaningful alt text ("Kitchen after deep clean"); decorative images get `alt=""`.
- Never use **color alone** for status (booking chips, diff views): add text or icons.
- Support **200% zoom** and **reflow at 320 CSS px** without horizontal scrolling. Don't disable pinch-zoom (no `maximum-scale=1`).
- Respect `prefers-reduced-motion` and `prefers-color-scheme`.

**Operable**
- Everything works with a **keyboard** and with **switch/voice control**. Visible focus styles (`:focus-visible`), logical tab order, no keyboard traps (especially the date picker and the modals).
- **Touch targets ≥ 24×24 CSS px** (WCAG 2.2 SC 2.5.8). Aim for 44×44 for primary buttons.
- **Focus not obscured** (SC 2.4.11): sticky headers and bottom nav must not cover the focused field.
- **Dragging alternatives** (SC 2.5.7): any drag (reordering checklist items, a map pin) has a tap alternative.
- A skip link to the main content; one `<h1>` per page and an ordered heading structure.

**Understandable**
- `<html lang="en">` (or `es`) switches with the language toggle; mixed-language snippets get `lang` attributes.
- Form fields have visible `<label>`s and `autocomplete` (`name`, `tel`, `email`, `street-address`, `postal-code`). Errors are announced (`aria-live="polite"` or focus moves to an error summary) and explain how to fix them.
- **Redundant entry** (SC 3.3.7): don't ask for the address twice in the booking flow; reuse saved properties.
- **Accessible authentication** (SC 3.3.8): magic link / OTP with `autocomplete="one-time-code"` and paste allowed; no cognitive puzzles.
- **Consistent help** (SC 3.2.6): "Help / WhatsApp / Call" stays in the same place on every page.
- Plain language; prices always shown all-in, with a fee breakdown.

**Robust**
- Native HTML first (`<button>`, `<input type="date">`, `<dialog>`, `<details>`). Use ARIA only when native elements can't do the job, and follow the APG patterns (tabs, combobox, dialog).
- Streaming chat text in the console goes into a container with `aria-live="polite"`; announce only completed messages so screen readers aren't flooded.
- Test with **VoiceOver (iOS Safari)** and **TalkBack (Android Chrome)**. These are the real-world combinations for our users.

## 4. Definition of Done (for every agent and human change)

- [ ] Unit and function tests added/updated and passing
- [ ] E2E happy path still passes on mobile viewports
- [ ] axe: no serious/critical violations; Lighthouse a11y ≥ 95, performance budget met
- [ ] Works offline where expected (app shell) and fails gracefully where not (booking requires network)
- [ ] No secrets in the bundle; console endpoints still require a session
- [ ] Copy reviewed in English **and** Spanish
- [ ] Checked on the Netlify Deploy Preview from a real phone for UI changes
