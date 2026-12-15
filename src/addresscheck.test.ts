import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { env } from "./config.ts";
import { AddressCheckError, _resetAddressCache, assertDeliverable, describeField, explainPrintRefusal, messageFor, onAddressFailure, verifyKey, type AddressFailure } from "./addresscheck.ts";

// A made-up address shaped like the real case (2026-11-19): a building's name on line 2 and no suite number. The
// PostGrid answers are what its live check said about the real address on 2026-11-20.
const harborTower = { line1: "350 Example Street", line2: "Harbor Tower", city: "Springfield", state: "IL", zip: "62701" };
const good = { line1: "1600 Pennsylvania Ave NW", city: "Washington", state: "DC", zip: "20500" };

const realFetch = globalThis.fetch;
const saved = { verify: env.postgridVerifyKey, api: env.postgridKey };
afterEach(() => {
  globalThis.fetch = realFetch;
  env.postgridVerifyKey = saved.verify;
  env.postgridKey = saved.api;
  _resetAddressCache();
});

// Fake PostGrid: answers contact creation with `status` per line1, records every call.
function fakePostgrid(answers: Record<string, { status: string; errors?: string } | "down" | number>) {
  const calls: { method: string; url: string; body?: any }[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method: init.method ?? "GET", url, body });
    if (init.method === "DELETE") return new Response(JSON.stringify({ id: "x", deleted: true }));
    const a = answers[body.addressLine1];
    if (a === "down") throw new TypeError("fetch failed");
    if (typeof a === "number") return new Response(JSON.stringify({ error: { message: "nope" } }), { status: a });
    return new Response(JSON.stringify({ id: `contact_${calls.length}`, addressStatus: a.status, addressErrors: a.errors ?? "" }));
  }) as typeof fetch;
  return calls;
}

test("messages: plain words for each problem, never PostGrid's raw code", () => {
  const suite = messageFor({ ...harborTower, line2: undefined }, "line1: Missing Value: Suite identifier");
  assert.equal(suite, "This building needs an apartment or suite number. Add it in the Apt, suite box, e.g. Apt 4B or Suite 1200.");
  const named = messageFor(harborTower, "generic: Missing Value: Complete Street Information");
  assert.match(named, /^USPS couldn't find this street address\. Check the house number and the street name\./);
  assert.match(named, /"Harbor Tower" looks like a building name; USPS needs the apartment or suite number there instead\./);
  assert.match(messageFor(good, "postalOrZip: Invalid"), /^The ZIP code doesn't match/);
  assert.equal(messageFor(good, "generic: whatever"), "USPS couldn't confirm this address. Check the street, city, state and ZIP code.");
  assert.doesNotMatch(messageFor({ ...harborTower, line2: "Apt 4B" }, "generic: whatever"), /building name/);
  for (const m of [suite, named]) assert.doesNotMatch(m, /Missing Value|generic:|line1:|Address check/);
  assert.equal(describeField("recipients.2"), "Recipient 3");
  assert.equal(describeField("from"), "Return address");
});

test("the live key is used only when one is set or the main key is live", () => {
  env.postgridVerifyKey = ""; env.postgridKey = "test_sk_abc";
  assert.equal(verifyKey(), "");
  env.postgridKey = "live_sk_abc";
  assert.equal(verifyKey(), "live_sk_abc");
  env.postgridVerifyKey = "live_sk_verify";
  assert.equal(verifyKey(), "live_sk_verify");
});

test("no live key: nothing is called and every order goes through", async () => {
  env.postgridVerifyKey = ""; env.postgridKey = "test_sk_abc";
  const calls = fakePostgrid({});
  await assertDeliverable([{ field: "to", address: harborTower }]);
  assert.equal(calls.length, 0);
});

test("a failed address is refused with its field; verified and corrected pass; contacts are deleted", async () => {
  env.postgridVerifyKey = "live_sk_verify";
  const calls = fakePostgrid({
    "350 Example Street": { status: "failed", errors: "generic: Missing Value: Complete Street Information" },
    "1600 Pennsylvania Ave NW": { status: "verified" },
    "88 Pine Ave": { status: "corrected" },
  });
  await assert.rejects(
    assertDeliverable([{ field: "to", address: harborTower }, { field: "from", address: good }]),
    (e: unknown) => {
      assert.ok(e instanceof AddressCheckError);
      assert.equal(e.fields.length, 1);
      assert.equal(e.fields[0].field, "to");
      assert.match(e.message, /^Recipient address: USPS couldn't find this street address/);
      assert.equal(e.fields[0].check, "usps");
      return true;
    },
  );
  await assertDeliverable([{ field: "from", address: { line1: "88 Pine Ave", city: "Denver", state: "CO", zip: "80202" } }]);
  // The check sends the address only: never a name or company.
  const created = calls.filter((c) => c.method === "POST");
  assert.ok(created.every((c) => c.body.firstName === "Sendpaper address check" && !("companyName" in c.body)));
  await new Promise((r) => setImmediate(r));
  assert.equal(calls.filter((c) => c.method === "DELETE").length, created.length);
});

test("results are cached, so a group or a retry doesn't ask twice", async () => {
  env.postgridVerifyKey = "live_sk_verify";
  const calls = fakePostgrid({ "1600 Pennsylvania Ave NW": { status: "verified" } });
  await assertDeliverable([{ field: "to", address: good }]);
  await assertDeliverable([{ field: "to", address: { ...good, line1: "1600  pennsylvania ave nw" } }]);
  assert.equal(calls.filter((c) => c.method === "POST").length, 1);
});

test("PostGrid down or refusing the call never blocks an order (fail open, not cached)", async () => {
  env.postgridVerifyKey = "live_sk_verify";
  const calls = fakePostgrid({ "350 Example Street": "down", "1600 Pennsylvania Ave NW": 500 });
  await assertDeliverable([{ field: "to", address: harborTower }, { field: "from", address: good }]);
  await assertDeliverable([{ field: "to", address: harborTower }]);
  assert.equal(calls.filter((c) => c.method === "POST").length, 3);
});

// Codes seen from PostGrid's live check in December 2026; the addresses here are made up.
test("messages: street direction, street type, a wrong unit and a wrong city each get their own sentence", () => {
  const grid = { line1: "1234 Example 700", city: "Exampleton", state: "UT", zip: "84000" };
  assert.match(messageFor(grid, "line1: Missing Value: Street direction"), /^The street is missing its direction \(N, S, E or W\)/);
  assert.match(messageFor(grid, "generic: Incorrect Value: Complete Street Information; line1: Incorrect Value: Street type"), /^The street type looks wrong/);
  const wrongUnit = messageFor({ ...good, line2: "Apt 99" }, "line1: Incorrect Value: Suite identifier");
  assert.match(wrongUnit, /^USPS doesn't list that apartment or suite number/);
  assert.doesNotMatch(wrongUnit, /needs an apartment/);
  assert.match(messageFor(good, "line1: Missing Value: Suite identifier"), /^This building needs an apartment/);
  assert.match(messageFor(good, "city: Incorrect Value: Municipality"), /city and state don't match/);
});

test("a print-time refusal names the right address in plain words", () => {
  const to = { line1: "1234 Example 700", city: "Exampleton", state: "UT", zip: "84000" };
  const r = explainPrintRefusal("You cannot send to '1234 EXAMPLE 700' because it failed verification: ['line1: Missing Value: Street direction']", to, good);
  assert.deepEqual(r?.field, "to");
  assert.match(r!.message, /missing its direction/);
  assert.doesNotMatch(r!.message, /Missing Value|line1:/);
  assert.equal(explainPrintRefusal("You cannot send from 'X' ['generic: Missing Value: Complete Street Information']", to, harborTower)?.field, "from");
  assert.equal(explainPrintRefusal("org_missing_payment_method_error", to, good), null);
});

// 2026-12-14: a sender abroad and an "Attn" line (the unpaid Meta legal-department orders).
test("messages for senders abroad, attention lines and the return address's country hint", () => {
  const iraq = { line1: "Street 12", city: "Amarah", state: "Maysan", country: "IQ" };
  const abroad = messageFor(iraq, "postalOrZip: Missing Value", "from");
  assert.match(abroad, /^We couldn't confirm this address in Iraq\./);
  assert.doesNotMatch(abroad, /ZIP|USPS/);
  const attn = messageFor({ ...good, line2: "Attn Legal Department" }, "generic: Missing Value: Complete Street Information", "to");
  assert.match(attn, /"Attn Legal Department" is an attention line/);
  assert.doesNotMatch(attn, /building name|Country box/);
  assert.match(messageFor(good, "generic: whatever", "from"), /choose your country in the Country box\.$/);
  assert.doesNotMatch(messageFor(good, "generic: whatever", "to"), /Country box/);
});

test("every failure is reported with PostGrid's reason; Send anyway returns them instead of throwing", async () => {
  env.postgridVerifyKey = "live_sk_verify";
  fakePostgrid({ "350 Example Street": { status: "failed", errors: "line1: Missing Value: Suite identifier" }, "1600 Pennsylvania Ave NW": { status: "verified" }, "9 Down St": "down" });
  const seen: { f: AddressFailure[]; ctx: unknown }[] = [];
  onAddressFailure((f, ctx) => seen.push({ f, ctx }));
  try {
    await assert.rejects(assertDeliverable([{ field: "to", address: harborTower }, { field: "from", address: good }], { ctx: { source: "web", analyticsId: "v1" } }), AddressCheckError);
    assert.equal(seen.length, 1);
    assert.deepEqual(seen[0].ctx, { source: "web", analyticsId: "v1" });
    assert.equal(seen[0].f.length, 1);
    const f = seen[0].f[0];
    assert.equal(f.field, "to"); assert.equal(f.country, "US"); assert.equal(f.region, "IL"); assert.equal(f.status, "failed");
    assert.equal(f.errors, "line1: Missing Value: Suite identifier");
    assert.equal(f.sentAnyway, false);
    assert.equal(JSON.stringify(f).includes("Example Street"), false, "the street is never reported");
    const kept = await assertDeliverable([{ field: "to", address: harborTower }], { sentAnyway: true });
    assert.equal(kept.length, 1); assert.equal(kept[0].sentAnyway, true);
    // A checker outage is reported (so we see it) but never blocks.
    const none = await assertDeliverable([{ field: "to", address: { ...good, line1: "9 Down St" } }]);
    assert.equal(none.length, 0);
    assert.equal(seen.at(-1)!.f[0].status, "unchecked");
  } finally { onAddressFailure(() => {}); }
});
