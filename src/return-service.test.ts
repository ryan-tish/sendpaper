import assert from "node:assert/strict";
import { test } from "node:test";
import { env, envelopeFrom, RETURN_SERVICE_CENTS } from "./config.ts";
import { CreateLetterSchema, CreatePostcardSchema, orderPrice, priceLines } from "./orders.ts";

// Certified + return receipt from abroad (Ryan, 2026-12-20): blocked unless Sendpaper is the return address (+$9.99).
const us = { name: "Sam Rivera", line1: "12 Oak St", city: "Austin", state: "TX", zip: "78701" };
const it = { name: "Giulia Rossi", line1: "Via Roma 1", city: "Pescara", zip: "65100", country: "IT" };
const content = { body: "x" };
const HQ = { name: "Sendpaper", line1: "100 Example Ave", line2: "Ste 5", city: "Austin", state: "TX", zip: "78701" };
const withHQ = <T>(fn: () => T) => { const old = env.returnAddress; env.returnAddress = HQ; try { return fn(); } finally { env.returnAddress = old; } };
const issue = (r: ReturnType<typeof CreateLetterSchema.safeParse>) => (r.success ? null : r.error.issues[0]);

test("a return receipt to a return address abroad is refused", () => {
  const r = CreateLetterSchema.safeParse({ to: us, from: it, content, certified: "certified_return_receipt" });
  assert.equal(r.success, false);
  assert.deepEqual(issue(r)!.path, ["certified"]);
  assert.match(issue(r)!.message, /outside the US/);
  // A US return address is unchanged.
  assert.equal(CreateLetterSchema.safeParse({ to: us, from: us, content, certified: "certified_return_receipt" }).success, true);
});

// 2026-12-21: PostGrid refused a paid plain-certified letter from abroad, so plain certified is refused too.
test("plain certified with a return address abroad is refused; a regular letter is fine", () => {
  const r = CreateLetterSchema.safeParse({ to: us, from: it, content, certified: "certified" });
  assert.deepEqual(issue(r)!.path, ["certified"]);
  assert.match(issue(r)!.message, /regular letter/);
  assert.equal(CreateLetterSchema.safeParse({ to: us, from: it, content }).success, true);
  assert.equal(CreateLetterSchema.safeParse({ to: us, from: us, content, certified: "certified" }).success, true);
  withHQ(() => assert.equal(CreateLetterSchema.safeParse({ to: us, from: it, content, certified: "certified" }).success, false, "return_to_sendpaper is return-receipt only"));
});

test("Sendpaper as return address: off without the setting, only with a return receipt", () => {
  assert.equal(CreateLetterSchema.safeParse({ to: us, from: it, content, certified: "certified_return_receipt", return_to_sendpaper: true }).success, false);
  withHQ(() => {
    assert.equal(CreateLetterSchema.safeParse({ to: us, from: it, content, certified: "certified_return_receipt", return_to_sendpaper: true }).success, true);
    assert.equal(CreateLetterSchema.safeParse({ to: us, from: us, content, certified: "certified_return_receipt", return_to_sendpaper: true }).success, true, "US senders may use it too");
    assert.deepEqual(issue(CreateLetterSchema.safeParse({ to: us, from: us, content, certified: "certified", return_to_sendpaper: true }))!.path, ["return_to_sendpaper"]);
    assert.match(issue(CreateLetterSchema.safeParse({ to: us, from: it, content, certified: "certified_return_receipt" }))!.message, /return_to_sendpaper/);
  });
});

test("price and receipt include the $9.99 add-on", () => {
  assert.equal(RETURN_SERVICE_CENTS, 999);
  const cents = orderPrice("letter_certified_rr", content, false, true);
  assert.equal(cents, 1099 + 999);
  const lines = priceLines({ product: "letter_certified_rr", content, express: false, discount_cents: 0, price_cents: cents, return_to_sendpaper: true });
  assert.equal(lines.length, 2);
  assert.equal(lines.reduce((t, l) => t + l.cents, 0), cents);
});

test("the envelope carries our address with the customer's name", () => {
  assert.deepEqual(envelopeFrom({ from_address: it, return_to_sendpaper: false }), it);
  withHQ(() => {
    const e = envelopeFrom({ from_address: it, return_to_sendpaper: true });
    assert.deepEqual(e, { name: "Giulia Rossi", company: "c/o Sendpaper", line1: "100 Example Ave", line2: "Ste 5", city: "Austin", state: "TX", zip: "78701" });
  });
});

// 2026-12-25 (Ryan): no Express with a return address outside the US, for letters and postcards.
test("express with a return address abroad is refused; First-Class abroad and express from the US are fine", () => {
  const r = CreateLetterSchema.safeParse({ to: us, from: it, content, express: true });
  assert.deepEqual(issue(r)!.path, ["express"]);
  assert.match(issue(r)!.message, /outside the US/);
  assert.equal(CreateLetterSchema.safeParse({ to: us, from: us, content, express: true }).success, true);
  const card = { front_headline: "Hi", message: "Hello" };
  const p = CreatePostcardSchema.safeParse({ to: us, from: it, content: card, express: true });
  assert.equal(p.success, false);
  assert.deepEqual(p.success ? null : p.error.issues[0]!.path, ["express"]);
  assert.equal(CreatePostcardSchema.safeParse({ to: us, from: it, content: card }).success, true);
  assert.equal(CreatePostcardSchema.safeParse({ to: us, from: us, content: card, express: true }).success, true);
});
