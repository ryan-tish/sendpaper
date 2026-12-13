import assert from "node:assert/strict";
import { test } from "node:test";
import { composeEmail } from "./email.ts";
import type { OrderRow } from "./orders.ts";
import { parseTracking } from "./usps.ts";

test("parseTracking: delivered by statusCategory or a code 01 scan; not delivered in transit", () => {
  const delivered = parseTracking({
    trackingNumber: "9407111111111111111111", statusCategory: "Delivered",
    statusSummary: "Your item was delivered at 12:55 pm on December 15, 2026 in AUSTIN, TX 78701",
    trackingEvents: [
      { eventType: "Delivered, Left with Individual", eventCode: "01", eventTimestamp: "2026-12-15T12:55:00-06:00" },
      { eventType: "Out for Delivery", eventCode: "OF", eventTimestamp: "2026-12-15T07:10:00-06:00" },
    ],
  });
  assert.deepEqual(delivered, { trackingNumber: "9407111111111111111111", delivered: true, at: "2026-12-15T12:55:00-06:00", summary: "Your item was delivered at 12:55 pm on December 15, 2026 in AUSTIN, TX 78701" });
  assert.equal(parseTracking({ trackingNumber: "X1234", trackingEvents: [{ eventCode: "01", eventTimestamp: "2026-12-15" }] })?.delivered, true);
  const transit = parseTracking({ trackingNumber: "X1234", statusCategory: "In Transit", trackingEvents: [{ eventType: "Arrived at USPS Regional Facility", eventCode: "10" }] });
  assert.equal(transit?.delivered, false);
  assert.equal(transit?.at, null);
  // A 207 failure item, or junk, is skipped.
  assert.equal(parseTracking({ trackingNumber: "X1234", statusCode: "404", error: { message: "not found" } }), null);
  assert.equal(parseTracking(null), null);
});

test("delivered email: date, USPS summary, tracking link; return receipt steps only with a return receipt", () => {
  const o = {
    id: "ord_d1", product: "letter_certified_rr", status: "mailed", price_cents: 1099, express: false, batch_id: null,
    to_address: { name: "Pat <Lee>", line1: "1 Main St", city: "Austin", state: "TX", zip: "78701" },
    from_address: { name: "Sam", line1: "2 Oak St", city: "Austin", state: "TX", zip: "78701" },
    content: { body: "PRIVATE LETTER TEXT" }, customer_email: "sam@example.com", operator_note: null,
    tracking_number: "9407111111111111111111", delivered_at: new Date("2026-12-15T18:55:00Z"), delivery_summary: "Delivered in AUSTIN, TX <b>",
  } as unknown as OrderRow;
  const { subject, html } = composeEmail("delivered", o);
  assert.equal(subject, "Your certified letter to Pat <Lee> was delivered");
  assert.match(html, /December 15, 2026/);
  assert.match(html, /AUSTIN, TX &#60;b&#62;/);
  assert.match(html, /tLabels=9407111111111111111111/);
  assert.match(html, /Return Receipt \(Electronic\)/);
  assert.ok(!html.includes("PRIVATE LETTER TEXT"));
  assert.ok(!composeEmail("delivered", { ...o, product: "letter_certified" } as OrderRow).html.includes("Return Receipt (Electronic)"));
});
