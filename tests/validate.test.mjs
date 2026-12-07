import { test } from "node:test";
import assert from "node:assert/strict";
import { validateBooking, validatePro, normalizePhone } from "../public/js/validate.js";

const good = { zip: "33301", date: "2027-01-10", name: "Ana", phone: "(954) 555-0123", email: "ana@example.com", consent: true };

test("valid booking has no errors", () => {
  assert.deepEqual(validateBooking(good, "2027-01-01"), []);
});

test("booking errors are reported per field", () => {
  const errs = validateBooking({ ...good, zip: "10001", date: "2026-12-01", email: "nope", phone: "123", consent: false }, "2027-01-01");
  assert.deepEqual(errs.map((e) => e.key).sort(), ["err_consent", "err_date", "err_email", "err_phone", "err_zip"]);
});

test("phone normalization accepts +1", () => {
  assert.equal(normalizePhone("+1 (305) 555-0100"), "3055550100");
});

test("pro application needs a service-area ZIP", () => {
  assert.equal(validatePro({ ...good, zip: "" })[0].field, "zip");
});
