import { test } from "node:test";
import assert from "node:assert/strict";
import { env } from "./config.ts";
import { subscribersCsv, unsubscribeHeaders, unsubscribeToken, unsubscribeUrl, validToken } from "./subscribers.ts";

env.adminToken = "test-admin-token-123";

test("unsubscribe links are signed, case-insensitive, and can't be reused for another address", () => {
  const t = unsubscribeToken("Alex@Example.com");
  assert.ok(validToken("alex@example.com", t));
  assert.ok(validToken(" ALEX@example.com ", t));
  assert.ok(!validToken("someone@example.com", t));
  assert.ok(!validToken("alex@example.com", "x"));
  assert.ok(!validToken("alex@example.com", ""));
  assert.match(unsubscribeUrl("Alex@Example.com"), /\/unsubscribe\?e=alex%40example\.com&t=[\w-]{32}$/);
});

test("campaign emails get one-click unsubscribe headers (Gmail/Yahoo bulk-sender rule)", () => {
  const h = unsubscribeHeaders("alex@example.com");
  assert.match(h["List-Unsubscribe"], /^<https?:\/\/[^>]+\/unsubscribe\?e=[^>]+>, <mailto:/);
  assert.equal(h["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
});

test("CSV quotes every cell and never lets a spreadsheet run a formula", () => {
  const csv = subscribersCsv([{ email: "=HYPERLINK(\"x\")@example.com", first_order: new Date("2026-11-01T10:00:00Z"), last_order: new Date("2026-12-01T10:00:00Z"), orders: 2, paid_orders: 1, sender_country: "GB", last_product: "letter" }]);
  const [head, row] = csv.trim().split("\r\n");
  assert.equal(head, "email,first_order,last_order,orders,paid_orders,sender_country,last_product,unsubscribe_url");
  assert.ok(row.startsWith(`"'=HYPERLINK(""x"")@example.com","2026-11-01","2026-12-01","2","1","GB","letter","`));
});
