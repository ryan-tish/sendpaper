import assert from "node:assert/strict";
import { test } from "node:test";
import { composeEmail, composeOrderLinks, trustpilotSnippet } from "./email.ts";
import type { OrderRow } from "./orders.ts";

const base = {
  id: "ord_test1", product: "letter_certified", status: "paid", price_cents: 1499, express: false, batch_id: null,
  to_address: { name: "Pat <Lee>", line1: "1 Main St", city: "Austin", state: "TX", zip: "78701" },
  from_address: { name: "Sam", line1: "2 Oak St", city: "Austin", state: "TX", zip: "78701" },
  content: { body: "PRIVATE LETTER TEXT" }, customer_email: "sam@example.com", operator_note: null, tracking_number: null,
} as unknown as OrderRow;

test("emails never quote the mail itself and escape names", () => {
  for (const kind of ["paid", "mailed", "refunded"] as const) {
    const { subject, html } = composeEmail(kind, base);
    assert.ok(!html.includes("PRIVATE LETTER TEXT") && !subject.includes("PRIVATE LETTER TEXT"), kind);
    assert.ok(html.includes("Pat &#60;Lee&#62;"), `${kind} escapes the recipient name`);
    assert.ok(html.includes("/o/ord_test1"), `${kind} links the order page`);
  }
});

test("paid: certified wording; a group gets one email for all its pieces", () => {
  assert.match(composeEmail("paid", base).html, /Certified Mail, with a tracking number/);
  const group = [base, { ...base, id: "ord_test2", price_cents: 1499 }].map((o) => ({ ...o, batch_id: "bat_1" })) as OrderRow[];
  const g = composeEmail("paid", group[0], group);
  assert.equal(g.subject, "We've got your 2 letters");
  assert.match(g.html, /\$29\.98/);
  assert.match(g.html, /\/b\/bat_1/);
});

test("mailed: tracking link when known, honest wording when not", () => {
  assert.match(composeEmail("mailed", { ...base, tracking_number: "9407111899223197428490" } as OrderRow).html, /tLabels=9407111899223197428490/);
  assert.match(composeEmail("mailed", base).html, /We'll email it to you as soon as it does/);
  assert.match(composeEmail("mailed", { ...base, product: "postcard_4x6", express: true } as OrderRow).html, /We'll email it to you/);
  assert.doesNotMatch(composeEmail("mailed", { ...base, product: "postcard_4x6" } as OrderRow).html, /tracking/i);
});

// 2026-12-25: a tracking number that arrives after the "mailed" email gets its own email.
test("tracking: the number and a USPS link, never the words of the mail", () => {
  const t = composeEmail("tracking", { ...base, tracking_number: "9407111899223197428490" } as OrderRow);
  assert.match(t.subject, /^Tracking number for your letter to /);
  assert.match(t.html, /tLabels=9407111899223197428490/);
  assert.doesNotMatch(t.html, /PRIVATE LETTER TEXT/);
});

test("order links: one link per order, status, nothing from the mail", () => {
  const r = composeOrderLinks([{ ...base, id: "ord_a", status: "mailed", created_at: new Date("2026-12-20T12:00:00Z") } as OrderRow, { ...base, id: "ord_b", status: "paid", created_at: new Date("2026-12-21T12:00:00Z") } as OrderRow]);
  assert.match(r.html, /\/o\/ord_a/);
  assert.match(r.html, /\/o\/ord_b/);
  assert.match(r.html, /Mailed/);
  assert.match(r.html, /Paid, waiting to print/);
  assert.doesNotMatch(r.html, /PRIVATE LETTER TEXT/);
});

test("refunded: amount and the operator's reason, escaped", () => {
  const r = composeEmail("refunded", { ...base, operator_note: "Address <unclear>" } as OrderRow);
  assert.match(r.html, /\$14\.99/);
  assert.match(r.html, /Address &#60;unclear&#62;/);
});

test("unpaid: one reminder, links the order page, never quotes the mail", () => {
  const u = composeEmail("unpaid", { ...base, status: "awaiting_payment", price_cents: 399 } as OrderRow);
  assert.equal(u.subject, "Your letter to Pat <Lee> hasn't been sent yet");
  assert.match(u.html, /\$3\.99/);
  assert.match(u.html, /only reminder/);
  assert.match(u.html, /\/o\/ord_test1/);
  assert.ok(!u.html.includes("PRIVATE LETTER TEXT"));
  const group = [base, { ...base, id: "ord_test2" }].map((o) => ({ ...o, batch_id: "bat_9", status: "awaiting_payment" })) as OrderRow[];
  const g = composeEmail("unpaid", group[0], group);
  assert.equal(g.subject, "Your 2 letters haven't been sent yet");
  assert.match(g.html, /\/b\/bat_9/);
});

test("payment_failed: only the order number, no names, addresses, product or content", () => {
  const { subject, html, } = composeEmail("payment_failed", base);
  assert.match(html, /ord_test1/);
  for (const secret of ["Pat", "Lee", "Sam", "Main St", "Oak St", "Austin", "78701", "PRIVATE LETTER TEXT", "letter", "Certified", "$9.99"]) {
    assert.ok(!html.includes(secret) && !subject.includes(secret), `leaks ${secret}`);
  }
  assert.match(html, /\/send"/);
});

test("Trustpilot snippet carries name, email and order id only, and can't close its script tag", () => {
  const snip = trustpilotSnippet({ ...base, from_address: { ...base.from_address, name: "Sam </script><b>" } } as OrderRow);
  const json = JSON.parse(snip.replace(/^<script type="application\/json\+trustpilot">/, "").replace(/<\/script>$/, ""));
  assert.deepEqual(json, { recipientName: "Sam </script><b>", recipientEmail: "sam@example.com", referenceId: "ord_test1" });
  assert.equal(snip.match(/<\/script>/g)?.length, 1);
  assert.ok(!snip.includes("PRIVATE LETTER TEXT") && !snip.includes("1 Main St"));
});

test("a big uploaded list gets one mailed email for the group and a capped paid list", () => {
  const group = Array.from({ length: 30 }, (_, i) => ({ ...base, id: `ord_big${i}`, batch_id: "batch_big", to_address: { ...base.to_address, name: `Person ${i}` } })) as OrderRow[];
  const mailed = composeEmail("mailed", group[0], group);
  assert.match(mailed.subject, /Your 30 letters are going in the mail/);
  assert.ok(mailed.html.includes("/b/batch_big"));
  const paid = composeEmail("paid", group[0], group);
  assert.match(paid.html, /and 5 more/);
  assert.ok(!paid.html.includes("Person 29"));
  // A small group still gets the per-letter mailed email.
  assert.match(composeEmail("mailed", group[0], group.slice(0, 3)).subject, /^(?!Your 3 letters)/);
});
