// Install prompt (Android/desktop) and a one-time hint on iOS, per docs/02-pwa-installability.md.
let deferred;
const btn = document.getElementById("install-btn");
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferred = e;
  btn.hidden = false;
});
btn?.addEventListener("click", async () => {
  if (!deferred) return;
  deferred.prompt();
  await deferred.userChoice;
  deferred = null;
  btn.hidden = true;
});

const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
const hint = document.getElementById("ios-hint");
if (isIOS && !standalone && !localStorage.getItem("cc-ios-hint-dismissed")) {
  hint.hidden = false;
  document.getElementById("ios-hint-close").addEventListener("click", () => {
    hint.hidden = true;
    localStorage.setItem("cc-ios-hint-dismissed", "1");
  });
}
