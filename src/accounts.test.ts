import assert from "node:assert/strict";
import { test } from "node:test";
import { ACCOUNT_PLAN, PRODUCTS } from "./config.ts";
import { checkPassword, hashPassword, lettersFor, passwordProblem, usd } from "./accounts.ts";
import { accountPrice, orderPrice, priceLines } from "./orders.ts";

test("a password is stored salted and only the right one checks out", async () => {
  const a = await hashPassword("correct-horse-9"), b = await hashPassword("correct-horse-9");
  assert.notEqual(a, b); // a new salt each time
  assert.match(a, /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
  assert.equal(await checkPassword("correct-horse-9", a), true);
  assert.equal(await checkPassword("correct-horse-8", a), false);
  assert.equal(await checkPassword("anything", ""), false);
  assert.equal(await checkPassword("anything", "plain$text"), false);
});

test("password rules", () => {
  assert.ok(passwordProblem("short"));
  assert.ok(passwordProblem("x".repeat(201)));
  assert.equal(passwordProblem("ten-chars!"), null);
});

test("the plan's numbers agree with each other", () => {
  assert.equal(ACCOUNT_PLAN.letters * ACCOUNT_PLAN.letterCents, ACCOUNT_PLAN.monthlyCents);
  assert.equal(lettersFor(ACCOUNT_PLAN.monthlyCents), ACCOUNT_PLAN.letters);
  assert.equal(lettersFor(124), 0);
  assert.equal(lettersFor(-5), 0);
  assert.equal(usd(2500), "$25.00");
});

test("an account pays the plan rate for a plain letter and the list price for everything else", () => {
  assert.equal(accountPrice("letter", { body: "Hi" }), ACCOUNT_PLAN.letterCents);
  assert.equal(accountPrice("letter", { body: "Hi" }, true), ACCOUNT_PLAN.letterCents + (orderPrice("letter", { body: "Hi" }, true) - PRODUCTS.letter.cents));
  assert.equal(accountPrice("letter_certified", { body: "Hi" }), PRODUCTS.letter_certified.cents);
  assert.equal(accountPrice("postcard_4x6", { message: "Hi" }), PRODUCTS.postcard_4x6.cents);
});

test("an account letter's receipt adds up to what is charged", () => {
  const o = { product: "letter" as const, content: { body: "Hi" }, express: true, discount_cents: 0, price_cents: accountPrice("letter", { body: "Hi" }, true), return_to_sendpaper: false, account_id: "acct_x" };
  const lines = priceLines(o);
  assert.equal(lines.reduce((t, l) => t + l.cents, 0), o.price_cents);
  assert.match(lines[0].label, /Business rate/);
  // The same order without an account keeps the list price line.
  assert.equal(priceLines({ ...o, account_id: null, price_cents: orderPrice("letter", { body: "Hi" }, true) })[0].cents, PRODUCTS.letter.cents);
});
