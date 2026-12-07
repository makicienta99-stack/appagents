import { quote, formatUSD } from "./pricing.js";
import { STRINGS, t } from "./i18n.js";
import { validateBooking, validatePro, normalizePhone } from "./validate.js";
import "./install.js";

const cfg = window.CLEANCONNECT_CONFIG || {};
const supabaseReady = Boolean(cfg.supabaseUrl && cfg.supabasePublishableKey);
let lang = localStorage.getItem("cc-lang") || (navigator.language || "en").slice(0, 2);
if (!STRINGS[lang]) lang = "en";

// ---------- language ----------
function applyLanguage() {
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    el.textContent = t(lang, el.dataset.i18n);
  });
  document.querySelectorAll("[data-i18n-aria-label]").forEach((el) => {
    el.setAttribute("aria-label", t(lang, el.dataset.i18nAriaLabel));
  });
  const toggle = document.getElementById("lang-toggle");
  toggle.lang = lang === "en" ? "es" : "en";
  document.getElementById("preferredLanguage").value = lang;
  updatePrice();
}

document.getElementById("lang-toggle").addEventListener("click", () => {
  lang = lang === "en" ? "es" : "en";
  localStorage.setItem("cc-lang", lang);
  applyLanguage();
});

// ---------- pricing ----------
const form = document.getElementById("booking-form");
const locale = () => (lang === "es" ? "es-US" : "en-US");

function readQuoteInput() {
  const fd = new FormData(form);
  return {
    service: fd.get("service"),
    bedrooms: Number(fd.get("bedrooms")),
    baths: Number(fd.get("baths")),
    frequency: fd.get("frequency"),
    addOns: fd.getAll("addOns"),
    sameDay: fd.get("sameDay") === "on",
  };
}

function row(label, value, cls = "") {
  return `<div class="price-row ${cls}"><dt>${label}</dt><dd>${value}</dd></div>`;
}

function updatePrice() {
  const input = readQuoteInput();
  document.getElementById("frequency-field").hidden = input.service !== "standard";
  const box = document.getElementById("price-summary");
  const q = quote(input);
  if (q.customQuote) {
    box.innerHTML = `<p>${t(lang, "customQuote")}</p>`;
    return q;
  }
  const L = locale();
  let html = "<dl>" + row(t(lang, "summaryCleaning"), formatUSD(q.baseCents + q.extraBathsCents, L));
  if (q.addOnCents) html += row(t(lang, "summaryAddOns"), formatUSD(q.addOnCents, L));
  if (q.discountCents) html += row(t(lang, "summaryDiscount"), "−" + formatUSD(q.discountCents, L));
  if (q.surchargeCents) html += row(t(lang, "summarySurcharge"), "+" + formatUSD(q.surchargeCents, L));
  html += row(t(lang, "summaryFee"), formatUSD(q.feeCents, L));
  html += row(t(lang, "summaryTotal"), formatUSD(q.totalCents, L), "total") + "</dl>";
  box.innerHTML = html;
  return q;
}
form.addEventListener("change", updatePrice);

// earliest date = today (local)
const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
document.getElementById("date").min = today;

// ---------- errors ----------
function fieldLabel(formEl, field) {
  const input = formEl.elements[field];
  const el = input?.labels?.[0] || input?.[0]?.labels?.[0];
  return el ? el.textContent.trim() : field;
}

function showErrors(formEl, summaryId, errors) {
  const summary = document.getElementById(summaryId);
  formEl.querySelectorAll("[aria-invalid]").forEach((el) => el.removeAttribute("aria-invalid"));
  if (!errors.length) {
    summary.hidden = true;
    summary.innerHTML = "";
    return;
  }
  const items = errors.map((e) => {
    const input = formEl.elements[e.field];
    if (input && input.setAttribute) input.setAttribute("aria-invalid", "true");
    const msg = t(lang, e.key, { field: fieldLabel(formEl, e.field) });
    return `<li><a href="#${input?.id || ""}">${msg}</a></li>`;
  });
  summary.innerHTML = `<h3>${t(lang, "errorsTitle")}</h3><ul>${items.join("")}</ul>`;
  summary.hidden = false;
  summary.focus();
}

// ---------- Supabase (publishable key only; RLS allows insert, never read) ----------
async function insertRow(table, row) {
  const res = await fetch(`${cfg.supabaseUrl}/rest/v1/${table}`, {
    method: "POST",
    headers: {
      apikey: cfg.supabasePublishableKey,
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    },
    body: JSON.stringify(row),
  });
  if (!res.ok) throw new Error(`Supabase ${res.status}`);
}

async function submitForm({ formEl, statusId, button, table, row, successKey }) {
  const status = document.getElementById(statusId);
  button.disabled = true;
  status.textContent = t(lang, "sending");
  status.className = "status";
  try {
    if (!supabaseReady) {
      console.info("[demo mode] would insert into", table, row);
      status.textContent = t(lang, "demoMode");
      status.className = "status status-warn";
      return;
    }
    await insertRow(table, row);
    formEl.reset();
    status.textContent = t(lang, successKey);
    status.className = "status status-ok";
    updatePrice();
  } catch (err) {
    console.error(err);
    status.textContent = t(lang, "errorGeneric");
    status.className = "status status-error";
  } finally {
    button.disabled = false;
  }
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const fd = new FormData(form);
  const data = Object.fromEntries(fd.entries());
  data.consent = fd.get("consent") === "on";
  const errors = validateBooking(data, today);
  showErrors(form, "booking-errors", errors);
  if (errors.length) return;

  const qi = readQuoteInput();
  const q = quote(qi);
  submitForm({
    formEl: form,
    statusId: "booking-status",
    button: form.querySelector('button[type="submit"]'),
    table: "booking_requests",
    successKey: "successBooking",
    row: {
      service: qi.service,
      bedrooms: qi.bedrooms,
      baths: qi.baths,
      frequency: qi.service === "standard" ? qi.frequency : "once",
      add_ons: qi.addOns,
      same_day: qi.sameDay,
      zip: data.zip.trim(),
      preferred_date: data.date,
      preferred_time: data.time,
      estimate_cents: q.customQuote ? null : q.totalCents,
      name: data.name.trim(),
      phone: normalizePhone(data.phone),
      email: data.email.trim().toLowerCase(),
      language: data.preferredLanguage,
      notes: (data.notes || "").trim() || null,
    },
  });
});

const proForm = document.getElementById("pro-form");
proForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const fd = new FormData(proForm);
  const data = Object.fromEntries(fd.entries());
  data.consent = fd.get("consent") === "on";
  const errors = validatePro(data);
  showErrors(proForm, "pro-errors", errors);
  if (errors.length) return;
  submitForm({
    formEl: proForm,
    statusId: "pro-status",
    button: proForm.querySelector('button[type="submit"]'),
    table: "pro_applications",
    successKey: "successPro",
    row: {
      name: data.name.trim(),
      phone: normalizePhone(data.phone),
      email: data.email.trim().toLowerCase(),
      zip: data.zip.trim(),
      experience_years: Number(data.experience),
      languages: fd.getAll("languages"),
      has_insurance: fd.get("hasInsurance") === "on",
    },
  });
});

applyLanguage();

// ---------- service worker ----------
if ("serviceWorker" in navigator && location.hostname !== "localhost") {
  navigator.serviceWorker.register("/sw.js").catch((e) => console.warn("SW registration failed", e));
}
