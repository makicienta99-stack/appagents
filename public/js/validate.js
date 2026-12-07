// Form validation shared by the browser and the tests.
import { isServiceZip } from "./pricing.js";

export function normalizePhone(v) {
  const digits = String(v || "").replace(/\D/g, "");
  return digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
}

export function isEmail(v) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || "").trim());
}

/** Returns a list of { field, key } errors. `today` is "YYYY-MM-DD". */
export function validateBooking(d, today) {
  const errors = [];
  if (!d.zip) errors.push({ field: "zip", key: "err_required" });
  else if (!isServiceZip(d.zip)) errors.push({ field: "zip", key: "err_zip" });
  if (!d.date) errors.push({ field: "date", key: "err_required" });
  else if (d.date < today) errors.push({ field: "date", key: "err_date" });
  errors.push(...validateContact(d));
  return errors;
}

export function validateContact(d) {
  const errors = [];
  if (!String(d.name || "").trim()) errors.push({ field: "name", key: "err_required" });
  if (!d.phone) errors.push({ field: "phone", key: "err_required" });
  else if (normalizePhone(d.phone).length !== 10) errors.push({ field: "phone", key: "err_phone" });
  if (!d.email) errors.push({ field: "email", key: "err_required" });
  else if (!isEmail(d.email)) errors.push({ field: "email", key: "err_email" });
  if (!d.consent) errors.push({ field: "consent", key: "err_consent" });
  return errors;
}

export function validatePro(d) {
  const errors = validateContact(d);
  if (!d.zip) errors.push({ field: "zip", key: "err_required" });
  else if (!isServiceZip(d.zip)) errors.push({ field: "zip", key: "err_zip" });
  return errors;
}
