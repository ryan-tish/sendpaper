import assert from "node:assert/strict";
import { test } from "node:test";
import { isSameRequest, requestHash, type OrderRow } from "./orders.ts";

const to = { name: "Sam Rivera", line1: "12 Oak St", city: "Austin", state: "TX", zip: "78701" };
const from = { name: "Alex Kim", line1: "88 Pine Ave", city: "Denver", state: "CO", zip: "80202" };
const base = { product: "letter" as const, to, from, content: { body: "Hello", font: "serif" }, source: "api" as const };
const row = (over: Partial<OrderRow> = {}) =>
  ({ product: "letter", to_address: to, from_address: from, content: base.content, express: false, return_to_sendpaper: false, batch_id: null, request_hash: requestHash(base), ...over }) as OrderRow;

test("a reused idempotency key returns the order only to the same request", () => {
  assert.equal(isSameRequest(row(), base), true);
  assert.equal(isSameRequest(row(), { ...base, content: { font: "serif", body: "Hello" } }), true); // field order doesn't matter
  assert.equal(isSameRequest(row(), { ...base, to: { ...to, name: "Someone Else" } }), false);
  assert.equal(isSameRequest(row(), { ...base, from: { ...from, line1: "1 Other St" } }), false);
  assert.equal(isSameRequest(row(), { ...base, content: { body: "Different", font: "serif" } }), false);
  assert.equal(isSameRequest(row(), { ...base, customer_email: "x@example.com" }), false);
  assert.equal(isSameRequest(row(), { ...base, express: true }), false);
  assert.equal(isSameRequest(row(), { ...base, product: "letter_certified" }), false);
});

test("a linked PDF is compared by the link sent, not by our stored copy", () => {
  const sent = { pdf_url: "https://example.com/a.pdf", font: "serif" };
  const o = row({ request_hash: requestHash({ ...base, content: sent }), content: { pdf_url: "/files/file_1", pdf_pages: 1 } as unknown as OrderRow["content"] });
  assert.equal(isSameRequest(o, { ...base, content: { pdf_url: "/files/file_2", pdf_pages: 1 }, request_content: sent }), true);
});

test("a single request never gets a group member back, since it links to the whole group", () => {
  assert.equal(isSameRequest(row({ batch_id: "batch_1" }), base), false);
  assert.equal(isSameRequest(row({ batch_id: "batch_1" }), { ...base, batch_id: "batch_2" }), true);
});

test("orders from before request_hash compare the stored details", () => {
  const old = row({ request_hash: null, customer_email: "filled-in-by-stripe@example.com" });
  assert.equal(isSameRequest(old, base), true);
  assert.equal(isSameRequest(old, { ...base, to: { ...to, zip: "78702" } }), false);
});
