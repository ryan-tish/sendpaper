import { test } from "node:test";
import assert from "node:assert/strict";
import { buyerStats, etMonth, type BuyerRow } from "./buyers.ts";

const addr = (line1: string, zip = "10001") => ({ name: "A Person", line1, city: "New York", state: "NY", zip });
const row = (paid: string, line1: string, email: string | null, checkout: string): BuyerRow => ({ paid_at: new Date(paid), email, from_address: addr(line1), checkout });
const NOW = new Date("2026-12-20T17:00:00Z");

test("one buyer per person: email or return address links their orders", () => {
  const s = buyerStats([
    row("2026-12-18T15:00:00Z", "1 Main St", "Alex@example.com", "ord_1"),
    row("2026-12-19T15:00:00Z", "1 Main St", null, "ord_2"), // same address, no email
    row("2026-12-19T16:00:00Z", "9 Other Ave", "alex@EXAMPLE.com", "ord_3"), // same email, new address
    row("2026-12-19T17:00:00Z", "5 Elm St", "sam@example.com", "bat_1"), // a group: one checkout, two orders
    row("2026-12-19T17:00:00Z", "5 Elm St", "sam@example.com", "bat_1"),
  ], NOW);
  assert.equal(s.allTime, 2);
  assert.equal(s.repeat, 1, "Alex paid on 3 checkouts; Sam's group is one checkout");
  assert.equal(s.mtd, 2);
  assert.equal(s.last30, 2);
});

test("windows match revenue: Eastern months, YTD, last 30 vs the 30 before, new buyers per month", () => {
  const s = buyerStats([
    row("2026-10-05T12:00:00Z", "1 Main St", "a@example.com", "o1"),
    row("2026-11-15T12:00:00Z", "1 Main St", "a@example.com", "o2"),
    row("2026-11-30T12:00:00Z", "2 Main St", "b@example.com", "o3"),
    row("2026-12-01T03:00:00Z", "3 Main St", "c@example.com", "o4"), // Nov 30, 10pm Eastern
    row("2025-12-10T12:00:00Z", "4 Main St", "d@example.com", "o5"),
  ], NOW);
  assert.equal(etMonth(new Date("2026-12-01T03:00:00Z")), "2026-11");
  assert.equal(s.mtd, 0);
  assert.equal(s.ytd, 3);
  assert.equal(s.last30, 2); // b (Nov 30) and c (Dec 1 UTC); a's Nov 15 is 35 days back
  assert.equal(s.prev30, 1);
  assert.equal(s.newLast30, 2);
  assert.deepEqual(s.months.get("2026-11"), { buyers: 3, newBuyers: 2 });
  assert.deepEqual(s.months.get("2026-10"), { buyers: 1, newBuyers: 1 });
});
