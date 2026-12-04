# 02 · Making CleanConnect installable (iPhone and Android), and when to use Capacitor

> Primary source: MDN, [Making PWAs installable](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable) (last modified Oct 6, 2026). Also see MDN's [Web app manifest reference](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest) and [Service Worker API](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API).

## 1. Minimum installability requirements

From MDN:

1. **A web app manifest** linked from **every page**: `<link rel="manifest" href="/manifest.webmanifest">`.
2. Chromium browsers (Chrome, Samsung Internet, Edge) require these manifest members:
   - `name` or `short_name`
   - `icons` with a **192px and a 512px** icon
   - `start_url`
   - `display` and/or `display_override`
   - `prefer_related_applications` set to `false` or left out
3. **HTTPS** (or `localhost` / `127.0.0.1` during development). Netlify serves every site and Deploy Preview over HTTPS automatically.
4. A **service worker** is *not* strictly required for installability, according to MDN. We still want one for offline support and fast repeat loads.

### Recommended `manifest.webmanifest` for CleanConnect

```json
{
  "name": "CleanConnect – South Florida Cleaning",
  "short_name": "CleanConnect",
  "description": "Book trusted cleaning pros in Miami-Dade, Broward and Palm Beach.",
  "id": "/",
  "start_url": "/?source=pwa",
  "scope": "/",
  "display": "standalone",
  "orientation": "portrait",
  "background_color": "#ffffff",
  "theme_color": "#0e7c86",
  "lang": "en-US",
  "icons": [
    { "src": "/icons/icon-192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "/icons/icon-512.png", "sizes": "512x512", "type": "image/png" },
    { "src": "/icons/icon-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ],
  "screenshots": [
    { "src": "/screens/home-mobile.png", "sizes": "1080x1920", "type": "image/png", "form_factor": "narrow", "label": "Book a cleaning in 60 seconds" }
  ],
  "shortcuts": [
    { "name": "Book a cleaning", "url": "/book" },
    { "name": "My bookings", "url": "/bookings" }
  ]
}
```

According to MDN, `description` and `screenshots` show up in the install prompt **on Android only**.

### iOS-specific tags (put them in `<head>` of every page)

```html
<link rel="apple-touch-icon" href="/icons/apple-touch-icon-180.png">
<meta name="apple-mobile-web-app-title" content="CleanConnect">
<meta name="theme-color" content="#0e7c86">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
```

## 2. How installation works on each platform (from MDN)

| Platform | How users install | Notes |
|---|---|---|
| **Android, Chrome with Google Mobile Services** | Browser install prompt or menu → *Install app* | Installed as a **WebAPK**: a real app-launcher entry, app switcher and system settings |
| **Android, Samsung Internet (Samsung devices)** | Install prompt | Also WebAPK |
| Android, Firefox / Edge / Opera / Chrome without GMS | "Add to Home screen" | Only a **browser-badged shortcut** that opens in the browser |
| **iOS / iPadOS 16.4+** | Share menu → **Add to Home Screen** in Safari, Chrome, Edge, Firefox or Orion | No automatic prompt |
| iOS 16.3 and earlier | Safari only | |
| Desktop Chromium | Install icon in the URL bar | |
| macOS Safari 17+ | File → Add to Dock | |

**Custom "Install" button:** listen for `beforeinstallprompt`, call `preventDefault()`, then call `prompt()` from our own button. **This doesn't work on iOS** (per MDN). On iPhone we have to show a short visual guide instead: "Tap Share, then Add to Home Screen". Show it once, only in Safari or other iOS browsers, only when the app isn't already in standalone mode (`window.matchMedia('(display-mode: standalone)').matches` or `navigator.standalone`).

```js
// install.js: progressive enhancement
let deferred;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferred = e;
  document.querySelector('#install-btn').hidden = false;
});
document.querySelector('#install-btn')?.addEventListener('click', async () => {
  if (!deferred) return;
  deferred.prompt();
  await deferred.userChoice;
  deferred = null;
});
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
if (isIOS && !standalone) showIOSInstallHint(); // our own small banner
```

## 3. Service worker strategy

- **App shell (HTML/CSS/JS/icons):** precache at install, serve cache-first, version the cache name on each deploy.
- **Pages and navigation:** network-first with a fallback to a cached `/offline.html`.
- **Supabase API calls (`*.supabase.co`), `/api/*` Netlify Functions and the Agent Console:** **network-only. Never cache them.** They carry authenticated, user-specific data, and stale data could cause double bookings.
- **Images (pro photos, before/after):** stale-while-revalidate with a size-limited cache.
- Updates: on a new service worker, show a "New version available – Refresh" toast instead of calling `skipWaiting()` silently. Every agent-approved commit triggers a redeploy, so this matters.
- Tools: hand-write a small SW (fine for a static site) or use Workbox. Register it only in production builds.

```js
// sw.js (minimal sketch)
const VERSION = 'cc-v1'; // bump per deploy (inject the build ID at build time)
const SHELL = ['/', '/index.html', '/styles.css', '/app.js', '/offline.html', '/icons/icon-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL))));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.pathname.startsWith('/api/') || url.pathname.startsWith('/console')
      || url.hostname.endsWith('supabase.co')) return; // network only
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).catch(() => caches.match('/offline.html')));
    return;
  }
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)));
});
```

Netlify caching headers: serve `sw.js` and `manifest.webmanifest` with `Cache-Control: no-cache` so browsers pick up new versions (set this in `netlify.toml` `[[headers]]`).

## 4. Push notifications (booking reminders, "your cleaner is on the way")

- **Android/desktop Chromium:** Web Push with the Push API plus a service worker works in the browser and in the installed app.
- **iOS/iPadOS 16.4+:** Web Push works **only for web apps added to the Home Screen**, and permission must be requested from a user gesture. In a regular Safari tab it doesn't work. ([Ionic blog on iOS 16.4 web push](https://ionic.io/blog/take-your-web-app-further-with-capacitor), [FluxBuilder](https://fluxbuilder.com/blog/native-vs-hybrid-vs-pwa)) Keep **SMS/email (e.g., Twilio, Resend) as the reliable channel** for critical messages like booking confirmations and on-the-way alerts, with push as an extra.

## 5. PWA or native wrapper (Capacitor)?

**Recommendation: launch as a PWA on Netlify.** Add Capacitor later only if one of the triggers below becomes a real requirement.

| Requirement | PWA | Needs Capacitor (or native) |
|---|---|---|
| Book, pay (Stripe Checkout/Elements), chat, reviews | ✅ | |
| Install to home screen, offline shell | ✅ (manual on iOS) | |
| Camera for checklist photos (`<input type="file" accept="image/*" capture>`) | ✅ | |
| Foreground geolocation for pro check-in | ✅ | |
| Push on iOS **without** asking users to add to Home Screen first | ❌ | ✅ |
| **Background** location tracking ("live map of your cleaner") | ❌ | ✅ |
| Listing in the **Apple App Store** / discoverability in store search | ❌ (Play Store is possible via a TWA / [PWABuilder](https://docs.pwabuilder.com/#/builder/quick-start)) | ✅ |
| Biometric login, NFC lockboxes, deep native integrations | Limited | ✅ |
| Reliable background sync / scheduled local notifications | Limited on iOS | ✅ |

**Capacitor** ([capacitorjs.com](https://capacitorjs.com/)) wraps the *same* web build in a native iOS/Android shell and exposes native plugins (Push, Geolocation, Camera, Biometrics). Because the site we deploy to Netlify *is* the web build, adding Capacitor later is mostly configuration, not a rewrite. Cost: Apple Developer Program ($99/yr), Google Play ($25 one-time), app review cycles, and store updates for native shell changes. Web content changes can still deploy instantly if the app loads the remote URL, but Apple's guidelines discourage "thin wrappers", so the shell should add native value such as push or location.

**Practical trigger for CleanConnect:** the **Pro (cleaner) app** is the likeliest to need Capacitor first, for background location during jobs and reliable push for new job offers. The **customer app** can stay a PWA much longer.

## 6. Installability checklist (for the QA agent)

- [ ] `manifest.webmanifest` linked on every HTML page, served as `application/manifest+json`
- [ ] 192px and 512px PNG icons, plus a maskable icon; `apple-touch-icon` 180px
- [ ] `start_url`, `scope`, `display: standalone`, `id` set
- [ ] HTTPS everywhere; no mixed content
- [ ] Service worker registered; `/offline.html` works in airplane mode
- [ ] Chrome DevTools → Application → Manifest shows no installability errors
- [ ] Lighthouse PWA/best-practices checks pass (see `05-testing-accessibility.md`)
- [ ] Tested on a real iPhone (Safari → Share → Add to Home Screen) and a real Android device (Chrome install prompt)
- [ ] Standalone mode respects safe areas (`env(safe-area-inset-*)`) on notched iPhones
