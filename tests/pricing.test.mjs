import { test } from "node:test";
import assert from "node:assert/strict";
import { quote, isServiceZip, BOOKING_FEE_CENTS } from "../public/js/pricing.js";

test("2-bed standard one-time matches the launch grid ($145 + $4 fee)", () => {
  const q = quote({ service: "standard", bedrooms: 2, baths: 2 });
  assert.equal(q.cleaningCents, 14500);
  assert.equal(q.feeCents, BOOKING_FEE_CENTS);
  assert.equal(q.totalCents, 14900);
});

test("biweekly standard gets 10% off the cleaning", () => {
  const q = quote({ service: "standard", bedrooms: 2, baths: 2, frequency: "biweekly" });
  assert.equal(q.cleaningCents, 13050);
});

test("recurring discount does not apply to deep cleans", () => {
  const q = quote({ service: "deep", bedrooms: 2, baths: 2, frequency: "weekly" });
  assert.equal(q.discountCents, 0);
  assert.equal(q.cleaningCents, 22000);
});

test("same-day STR turnover adds 25%", () => {
  const base = quote({ service: "str_turnover", bedrooms: 1, baths: 1 });
  const rush = quote({ service: "str_turnover", bedrooms: 1, baths: 1, sameDay: true });
  assert.equal(rush.cleaningCents, Math.round(base.cleaningCents * 1.25));
});

test("add-ons and extra bathrooms are priced", () => {
  const q = quote({ service: "standard", bedrooms: 3, baths: 4, addOns: ["oven", "fridge", "oven"] });
  assert.equal(q.extraBathsCents, 4000);
  assert.equal(q.addOnCents, 7000); // duplicates counted once
  assert.equal(q.cleaningCents, 18500 + 4000 + 7000);
});

test("members pay no booking fee", () => {
  assert.equal(quote({ service: "standard", bedrooms: 1, member: true }).feeCents, 0);
});

test("4+ bedrooms need a custom quote", () => {
  assert.deepEqual(quote({ service: "deep", bedrooms: 4 }), { customQuote: true });
});

test("invalid input throws", () => {
  assert.throws(() => quote({ service: "windows", bedrooms: 2 }));
  assert.throws(() => quote({ service: "standard", bedrooms: 0 }));
  assert.throws(() => quote({ service: "standard", bedrooms: 2, addOns: ["hot_tub"] }));
});

test("service area ZIPs", () => {
  for (const z of ["33101", "33301", "33432", "33480", "33299"]) assert.ok(isServiceZip(z), z);
  for (const z of ["32801", "3330", "333011", "abcde", "10001"]) assert.ok(!isServiceZip(z), z);
});
