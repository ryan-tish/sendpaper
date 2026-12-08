import { test } from "node:test";
import assert from "node:assert/strict";
import { PRODUCTS } from "./config.ts";
import { LETTER_RIVALS, landing } from "./landing.ts";

// The homepage chart says Sendpaper is the lowest no-account price for a letter. If our letter price goes up (or a
// rival's posted price is updated below ours), this fails so the claim can't go live untrue.
test("homepage price chart: our letter is cheaper than every listed rival", () => {
  for (const r of LETTER_RIVALS) assert.ok(PRODUCTS.letter.cents < r.cents, `${r.name} ${r.cents} <= ours ${PRODUCTS.letter.cents}`);
});

test("homepage renders the chart and the Enterprise card", () => {
  const html = landing();
  assert.match(html, /class="cmp"/);
  assert.match(html, /href="\/enterprise">Talk to us</);
  assert.doesNotMatch(html, /class="ent"/);
});
