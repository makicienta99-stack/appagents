import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { STRINGS } from "../public/js/i18n.js";

test("English and Spanish have the same keys", () => {
  assert.deepEqual(Object.keys(STRINGS.es).sort(), Object.keys(STRINGS.en).sort());
});

test("every data-i18n key in index.html exists", () => {
  const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  const keys = [...html.matchAll(/data-i18n(?:-aria-label)?="([^"]+)"/g)].map((m) => m[1]);
  for (const k of keys) assert.ok(k in STRINGS.en, `missing key: ${k}`);
});
